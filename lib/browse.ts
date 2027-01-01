/**
 * Browse: one list shape over three sources (see GET /api/browse in .planning/api/API-CONTRACT.md).
 *
 * - scope `on`      -> LibraryTitle (DB, Jellyfin posters)
 * - scope `missing` -> Jellyseerr results minus the library
 * - scope `all`     -> Jellyseerr results with `onSurflix` marked
 *
 * Server only. Throws `BrowseError` with a contract error code.
 */
import type { Prisma } from '@prisma/client';
import { prisma } from '@/lib/db';
import { jellyseerr, JellyseerrMediaItem } from '@/lib/jellyseerr';
import { smartSearch, getItemYear } from '@/lib/search';
import { genreIdFor, genreNames, genreNameWhere } from '@/lib/genre-map';
import { scheduleLibrarySync } from '@/lib/library-sync';

export type Scope = 'on' | 'missing' | 'all';
export type BrowseType = 'movie' | 'tv';
/**
 * `released` = newest release first (all scopes). `added` = newest addition to the library (`on` only).
 * `trending`, `soon` (`soon` not in `on`). The old `new` is resolved by the route: `on` -> `added`
 * (what it always meant there), `missing`/`all` -> `released`.
 */
export type BrowseSort = 'released' | 'added' | 'trending' | 'soon';

export interface BrowseParams {
  scope: Scope;
  q?: string;
  type?: BrowseType;
  genre?: number;
  /** Inclusive release-year range; either end may be open. A single year is from == to. */
  yearFrom?: number;
  yearTo?: number;
  sort: BrowseSort;
  page: number;
  /** Set only when the caller sent `limit`. */
  limit?: number;
}

export interface BrowseItem {
  tmdbId: number;
  mediaType: BrowseType;
  title: string;
  year: number | null;
  posterPath: string | null;
  jellyfinId: string | null;
  onSurflix: boolean;
  partly: boolean;
}

export interface BrowseResult {
  scope: Scope;
  items: BrowseItem[];
  page: number;
  hasMore: boolean;
  total: number | null;
  outside: { items: BrowseItem[]; error?: true } | null;
}

export class BrowseError extends Error {
  constructor(public code: 'badParam' | 'badSort' | 'shortQuery' | 'upstream' | 'db', public status: number, message: string) {
    super(message);
  }
}

const ON_PAGE = 60;
const FILL_TARGET = 20;
const MAX_UPSTREAM_PAGES = 3;
const OUTSIDE_LIMIT = 6;
const OUTSIDE_TIMEOUT_MS = 4000;
const TRENDING_TTL = 60 * 60 * 1000;
const TRENDING_PAGES = 5;

// ---- Trending cache (Jellyseerr pages; the library overlay runs after the cache) -----------------

const trendingCache = new Map<number, { items: JellyseerrMediaItem[]; totalPages: number; expiresAt: number }>();

async function trendingPage(page: number) {
  const hit = trendingCache.get(page);
  if (hit && hit.expiresAt > Date.now()) return hit;
  const data = await jellyseerr.getTrending(page);
  const entry = {
    items: (data.results || []).filter((i) => i.mediaType === 'movie' || i.mediaType === 'tv'),
    totalPages: data.totalPages || 1,
    expiresAt: Date.now() + TRENDING_TTL,
  };
  trendingCache.set(page, entry);
  return entry;
}

// ---- Library lookups ------------------------------------------------------------------------------

type LibRow = { tmdbId: number; mediaType: string; title: string; year: number | null; jellyfinId: string; genres: string | null };

function k(type: string, id: number) {
  return `${type}:${id}`;
}

async function libraryMap(items: JellyseerrMediaItem[]): Promise<Map<string, LibRow>> {
  const ids = Array.from(new Set(items.map((i) => i.id)));
  if (!ids.length) return new Map();
  const rows = await prisma.libraryTitle.findMany({
    where: { tmdbId: { in: ids } },
    select: { tmdbId: true, mediaType: true, title: true, year: true, jellyfinId: true, genres: true },
  });
  return new Map(rows.map((r) => [k(r.mediaType, r.tmdbId), r]));
}

function rowToItem(r: LibRow, posterPath: string | null = null): BrowseItem {
  return {
    tmdbId: r.tmdbId, mediaType: r.mediaType as BrowseType, title: r.title, year: r.year,
    posterPath, jellyfinId: r.jellyfinId, onSurflix: true, partly: false,
  };
}

function mediaToItem(m: JellyseerrMediaItem, lib: Map<string, LibRow>): BrowseItem {
  const row = lib.get(k(m.mediaType, m.id));
  return {
    tmdbId: m.id,
    mediaType: m.mediaType as BrowseType,
    title: (row?.title ?? m.title ?? m.name ?? '').trim(),
    year: row?.year ?? getItemYear(m),
    posterPath: m.posterPath ?? null,
    jellyfinId: row?.jellyfinId ?? null,
    onSurflix: !!row,
    partly: !row && m.mediaInfo?.status === 4,
  };
}

// ---- scope = on -----------------------------------------------------------------------------------

/**
 * Newest release first: release year desc, then the Jellyfin premiere date desc (orders titles inside a
 * year), then title A-Z. A title with no year sorts after every dated one; inside a year, one with no
 * premiere date sorts after the dated ones. `releasedAt` is null until the library is synced once after
 * the column was added, so until then this is simply year desc, title A-Z.
 */
const RELEASED_ORDER: Prisma.LibraryTitleOrderByWithRelationInput[] = [
  { year: { sort: 'desc', nulls: 'last' } },
  { releasedAt: { sort: 'desc', nulls: 'last' } },
  { title: 'asc' },
];

type Dated = { year: number | null; releasedAt: Date | null; title: string };
function releasedDesc(a: Dated, b: Dated) {
  if (a.year !== b.year) return a.year == null ? 1 : b.year == null ? -1 : b.year - a.year;
  const ra = a.releasedAt?.getTime() ?? null;
  const rb = b.releasedAt?.getTime() ?? null;
  if (ra !== rb) return ra == null ? 1 : rb == null ? -1 : rb - ra;
  return 0;
}

// New releasedAt column: if no row has it yet, fill it with one background sync (once per process),
// the same way Just added backfilled addedAt.
let releasedBackfill = false;
async function backfillReleased() {
  if (releasedBackfill) return;
  releasedBackfill = true;
  try {
    const dated = await prisma.libraryTitle.count({ where: { releasedAt: { not: null } } });
    if (dated === 0) scheduleLibrarySync();
  } catch {
    /* the list itself still works */
  }
}

function genreWhere(genre: number, type?: BrowseType) {
  const types: BrowseType[] = type ? [type] : ['movie', 'tv'];
  const branches = types
    .map((t) => {
      const names = genreNames(genre, t);
      if (!names.length) return null;
      return { AND: [{ mediaType: t }, { OR: names.flatMap(genreNameWhere) }] };
    })
    .filter(Boolean) as object[];
  // Unknown genre id: match nothing instead of ignoring the filter.
  return branches.length ? { OR: branches } : { id: '__none__' };
}

function hasYears(p: BrowseParams) {
  return p.yearFrom != null || p.yearTo != null;
}

function inYears(p: BrowseParams, y: number | null) {
  if (!hasYears(p)) return true;
  if (y == null) return false;
  return (p.yearFrom == null || y >= p.yearFrom) && (p.yearTo == null || y <= p.yearTo);
}

function libraryWhere(p: BrowseParams) {
  const and: object[] = [];
  if (p.type) and.push({ mediaType: p.type });
  if (hasYears(p)) {
    const year: { gte?: number; lte?: number } = {};
    if (p.yearFrom != null) year.gte = p.yearFrom;
    if (p.yearTo != null) year.lte = p.yearTo;
    and.push({ year });
  }
  if (p.genre) and.push(genreWhere(p.genre, p.type));
  if (p.q) {
    and.push({
      OR: [{ title: { contains: p.q } }, { originalTitle: { contains: p.q } }, { directors: { contains: p.q } }],
    });
  }
  return and.length ? { AND: and } : {};
}

async function browseOn(p: BrowseParams): Promise<BrowseResult> {
  const size = Math.min(p.limit ?? ON_PAGE, ON_PAGE);
  const skip = (p.page - 1) * size;
  const where = libraryWhere(p);
  const select = { tmdbId: true, mediaType: true, title: true, year: true, jellyfinId: true, genres: true, addedAt: true, releasedAt: true } as const;

  try {
    if (p.sort === 'trending') {
      // The library's share of Jellyseerr trending pages 1-5, in trending order.
      const pages = await Promise.all(
        Array.from({ length: TRENDING_PAGES }, (_, i) => trendingPage(i + 1).catch(() => null)),
      );
      const trending = pages.flatMap((pg) => pg?.items ?? []);
      if (!trending.length && pages.every((pg) => pg === null)) {
        throw new BrowseError('upstream', 502, 'Trending is unavailable.');
      }
      const rows = await prisma.libraryTitle.findMany({
        where: { AND: [where, { tmdbId: { in: Array.from(new Set(trending.map((i) => i.id))) } }] },
        select,
      });
      const byKey = new Map(rows.map((r) => [k(r.mediaType, r.tmdbId), r]));
      const seen = new Set<string>();
      const ordered: BrowseItem[] = [];
      for (const m of trending) {
        const key = k(m.mediaType, m.id);
        const row = byKey.get(key);
        if (!row || seen.has(key)) continue;
        seen.add(key);
        ordered.push(rowToItem(row, m.posterPath ?? null));
      }
      const items = ordered.slice(skip, skip + size);
      return { scope: 'on', items, page: p.page, hasMore: skip + size < ordered.length, total: ordered.length, outside: null };
    }

    if (p.q) {
      // Relevance first (exact, prefix, contains, other), then the chosen sort as the tie-break.
      const rows = await prisma.libraryTitle.findMany({ where, select, take: 500 });
      const lc = p.q.toLowerCase();
      const score = (t: string) => {
        const x = t.toLowerCase();
        return x === lc ? 0 : x.startsWith(lc) ? 1 : x.includes(lc) ? 2 : 3;
      };
      const tie =
        p.sort === 'added'
          ? (a: (typeof rows)[number], b: (typeof rows)[number]) => (b.addedAt?.getTime() ?? 0) - (a.addedAt?.getTime() ?? 0)
          : releasedDesc;
      rows.sort((a, b) => score(a.title) - score(b.title) || tie(a, b) || a.title.localeCompare(b.title));
      return {
        scope: 'on',
        items: rows.slice(skip, skip + size).map((r) => rowToItem(r)),
        page: p.page,
        hasMore: skip + size < rows.length,
        total: rows.length,
        outside: null,
      };
    }

    if (p.sort === 'released') void backfillReleased();
    const [rows, total] = await Promise.all([
      prisma.libraryTitle.findMany({
        where,
        select,
        orderBy:
          p.sort === 'added'
            ? [{ addedAt: { sort: 'desc', nulls: 'last' } }, { year: { sort: 'desc', nulls: 'last' } }, { title: 'asc' }]
            : RELEASED_ORDER,
        skip,
        take: size,
      }),
      prisma.libraryTitle.count({ where }),
    ]);
    return { scope: 'on', items: rows.map((r) => rowToItem(r)), page: p.page, hasMore: skip + size < total, total, outside: null };
  } catch (err) {
    if (err instanceof BrowseError) throw err;
    console.error('[browse] db error:', (err as Error).message);
    throw new BrowseError('db', 500, 'Could not read the library.');
  }
}

// ---- scope = missing | all ------------------------------------------------------------------------

function isoDay(offsetDays = 0) {
  return new Date(Date.now() + offsetDays * 86400000).toISOString().slice(0, 10);
}

function interleave<T>(a: T[], b: T[]): T[] {
  const out: T[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    if (i < a.length) out.push(a[i]);
    if (i < b.length) out.push(b[i]);
  }
  return out;
}

interface UpstreamPage {
  items: JellyseerrMediaItem[];
  totalPages: number;
}

async function discoverPage(p: BrowseParams, page: number): Promise<UpstreamPage> {
  const types: BrowseType[] = p.type ? [p.type] : ['movie', 'tv'];
  const today = isoDay();
  const tomorrow = isoDay(1);

  const calls = types.map(async (type): Promise<UpstreamPage | null> => {
    const params: Record<string, unknown> = { page };
    if (p.genre) {
      const g = genreIdFor(p.genre, type);
      if (g == null) return null; // this type has no such genre
      params.genre = g;
    }
    const from = type === 'movie' ? 'primaryReleaseDateGte' : 'firstAirDateGte';
    const to = type === 'movie' ? 'primaryReleaseDateLte' : 'firstAirDateLte';
    const dateSort = type === 'movie' ? 'primary_release_date' : 'first_air_date';

    let gte: string | undefined;
    let lte: string | undefined;
    if (p.yearFrom != null) gte = `${p.yearFrom}-01-01`;
    if (p.yearTo != null) lte = `${p.yearTo}-12-31`;
    if (p.sort === 'soon') {
      gte = gte && gte > tomorrow ? gte : tomorrow;
      if (lte && lte < gte) return { items: [], totalPages: 1 }; // the range is already over
      params.sortBy = `${dateSort}.asc`;
    } else if (p.sort === 'released') {
      if (!lte || lte > today) lte = today;
      params.sortBy = `${dateSort}.desc`;
    } else {
      params.sortBy = 'popularity.desc';
    }
    if (gte) params[from] = gte;
    if (lte) params[to] = lte;

    const data = type === 'movie' ? await jellyseerr.discoverMovies(params as any) : await jellyseerr.discoverTv(params as any);
    return {
      items: (data.results || []).map((r) => ({ ...r, mediaType: type })),
      totalPages: data.totalPages || 1,
    };
  });

  const res = (await Promise.all(calls)).filter(Boolean) as UpstreamPage[];
  if (res.length === 2) return { items: interleave(res[0].items, res[1].items), totalPages: Math.max(res[0].totalPages, res[1].totalPages) };
  return res[0] ?? { items: [], totalPages: 1 };
}

async function upstreamPage(p: BrowseParams, page: number): Promise<UpstreamPage> {
  if (p.q) {
    const r = await smartSearch(p.q, page);
    let items = r.results.filter((i) => i.mediaType === 'movie' || i.mediaType === 'tv');
    if (p.type) items = items.filter((i) => i.mediaType === p.type);
    if (hasYears(p)) items = items.filter((i) => inYears(p, getItemYear(i)));
    if (p.genre) {
      items = items.filter((i) => {
        const g = genreIdFor(p.genre!, i.mediaType as BrowseType);
        return g != null && (i.genreIds ?? []).includes(g);
      });
    }
    const dateOf = (i: JellyseerrMediaItem) => i.releaseDate || i.firstAirDate || '';
    // release date desc; no date last (an empty string would sort last anyway, this says so)
    if (p.sort === 'released') items = [...items].sort((a, b) => dateOf(b).localeCompare(dateOf(a)));
    if (p.sort === 'soon') {
      const t = isoDay();
      items = items.filter((i) => dateOf(i) > t).sort((a, b) => dateOf(a).localeCompare(dateOf(b)));
    }
    return { items, totalPages: r.totalPages || 1 };
  }
  if (p.sort === 'trending' && !p.genre && !hasYears(p)) {
    const r = await trendingPage(page);
    return { items: p.type ? r.items.filter((i) => i.mediaType === p.type) : r.items, totalPages: r.totalPages };
  }
  return discoverPage(p, page);
}

async function browseUpstream(p: BrowseParams): Promise<BrowseResult> {
  const target = p.limit ?? FILL_TARGET;
  const maxPages = p.scope === 'missing' ? MAX_UPSTREAM_PAGES : 1;
  const acc: BrowseItem[] = [];
  const seen = new Set<string>();
  let page = p.page;
  let lastPage = p.page;
  let totalPages = 1;

  try {
    for (let n = 0; n < maxPages; n++) {
      const up = await upstreamPage(p, page);
      lastPage = page;
      totalPages = up.totalPages;
      const media = up.items.filter((i) => (i.mediaType === 'movie' || i.mediaType === 'tv') && !seen.has(k(i.mediaType, i.id)));
      const lib = await libraryMap(media);
      for (const m of media) {
        seen.add(k(m.mediaType, m.id));
        const item = mediaToItem(m, lib);
        if (p.scope === 'missing' && item.onSurflix) continue;
        acc.push(item);
      }
      if (acc.length >= target || page >= totalPages) break;
      page++;
    }
  } catch (err) {
    if (err instanceof BrowseError) throw err;
    console.error('[browse] upstream error:', (err as Error).message);
    throw new BrowseError('upstream', 502, 'The catalogue is unavailable right now.');
  }

  const cut = p.limit != null && acc.length > p.limit;
  const items = p.limit != null ? acc.slice(0, p.limit) : acc;
  return { scope: p.scope, items, page: lastPage, hasMore: cut || lastPage < totalPages, total: null, outside: null };
}

// ---- entry point ----------------------------------------------------------------------------------

async function outsideSearch(p: BrowseParams): Promise<{ items: BrowseItem[]; error?: true }> {
  const work = browseUpstream({ ...p, scope: 'missing', page: 1, limit: OUTSIDE_LIMIT, sort: 'trending', type: undefined, genre: undefined, yearFrom: undefined, yearTo: undefined })
    .then((r) => ({ items: r.items }) as { items: BrowseItem[]; error?: true });
  const timeout = new Promise<{ items: BrowseItem[]; error: true }>((resolve) =>
    setTimeout(() => resolve({ items: [], error: true }), OUTSIDE_TIMEOUT_MS),
  );
  try {
    return await Promise.race([work, timeout]);
  } catch {
    return { items: [], error: true };
  }
}

export async function browse(p: BrowseParams): Promise<BrowseResult> {
  if (p.scope === 'on') {
    const r = await browseOn(p);
    if (p.q && r.items.length === 0 && p.page === 1) r.outside = await outsideSearch(p);
    return r;
  }
  return browseUpstream(p);
}
