/**
 * Data for the cinematic landing (signed-out Home, behind the `landingCinema()` flag).
 * Contract: .geeky/slices/landing-cinematic/PLAN.md §2.2. Curated constants measured offline (T2 writes the
 * numbers); no schema change and no Jellyseerr call on the request path. Server only.
 *
 * - Hero: HERO_POOL (8 titles), one per WIB day: pool[day % 8], walking forward to the first title that is in
 *   LibraryTitle (the credit links to /title/{type}/{id}). None available -> `hero: null` = the plain-room hero (LC-03).
 * - Shelf (12) and strip (8): LOVED, then the Explore pair; one shared `used` set, order hero > shelf > pair > strip.
 * - Everything but the day pick is cached for 10 minutes.
 */
import { prisma } from '@/lib/db';
import { getLandingPair } from '@/lib/landing-data';

export type ScrimStep = 'S0' | 'S1' | 'S2';
export type MediaKind = 'movie' | 'tv';

export interface HeroPoolEntry {
  tmdbId: number;
  mediaType: MediaKind;
  /** TMDB backdrop path, pinned so the image and its measured scrim step stay together */
  backdropPath: string;
  /** average colour x 0.64 (the field behind the image while it loads) */
  color: string;
  /** scrim step at >=1280, 768-1279 and <768 */
  steps: { d: ScrimStep; t: ScrimStep; p: ScrimStep };
}

export interface LovedEntry {
  tmdbId: number;
  mediaType: MediaKind;
  /** placeholder colour of the Jellyfin poster while it loads */
  color: string;
}

export interface CinemaHero {
  tmdbId: number;
  mediaType: MediaKind;
  title: string;
  year: number | null;
  jellyfinId: string;
  backdropPath: string;
  color: string;
  steps: { d: ScrimStep; t: ScrimStep; p: ScrimStep };
  /** credit link */
  href: string;
}

export interface CinemaPoster {
  tmdbId: number;
  mediaType: MediaKind;
  title: string;
  year: number | null;
  /** poster = posterUrl(jellyfinId, jellyfinBase, width) from lib/jellyfin.ts */
  jellyfinId: string;
  color: string;
  href: string;
}

export interface CinemaPair {
  from: CinemaPoster;
  to: CinemaPoster;
  relationship: string;
  reason: string;
  reasonId: string | null;
}

export interface CinemaData {
  /** null = plain-room hero (no credit, text only) */
  hero: CinemaHero | null;
  /** up to 12 */
  shelf: CinemaPoster[];
  pair: CinemaPair | null;
  /** up to 8; shorter when titles are missing from the library */
  strip: CinemaPoster[];
}

export const SHELF_SIZE = 12;
export const STRIP_SIZE = 8;

// ── HERO_POOL ── PLACEHOLDERS from the spike (spike/app/spike/data.ts, measured at S0/S1 only); T2 overwrites ──
// (scripts/measure-hero-pool.mjs). Order is the rotation order.
export const HERO_POOL: HeroPoolEntry[] = [
  { tmdbId: 70523, mediaType: 'tv', backdropPath: '/3jDXL4Xvj3AzDOF6UH1xeyHW8MH.jpg', color: '#181a19', steps: { d: 'S1', t: 'S0', p: 'S0' } }, // Dark
  { tmdbId: 1368337, mediaType: 'movie', backdropPath: '/iDiTY1wA35YWzTmXLTtqaxtN6tc.jpg', color: '#4e2d1f', steps: { d: 'S0', t: 'S0', p: 'S0' } }, // The Odyssey
  { tmdbId: 872585, mediaType: 'movie', backdropPath: '/neeNHeXjMF5fXoCJRsOmkNGC7q.jpg', color: '#7c4f28', steps: { d: 'S1', t: 'S1', p: 'S1' } }, // Oppenheimer
  { tmdbId: 670, mediaType: 'movie', backdropPath: '/rwf5SUTiEsmfkXAgy15R0UtJUtv.jpg', color: '#1f172a', steps: { d: 'S0', t: 'S0', p: 'S0' } }, // Oldboy
  { tmdbId: 550, mediaType: 'movie', backdropPath: '/c6OLXfKAk5BKeR6broC8pYiCquX.jpg', color: '#0a1a20', steps: { d: 'S0', t: 'S0', p: 'S0' } }, // Fight Club
  { tmdbId: 694, mediaType: 'movie', backdropPath: '/AdKA2F1SzYPhSZdEbjH1Zh75UVQ.jpg', color: '#38160b', steps: { d: 'S0', t: 'S0', p: 'S0' } }, // The Shining
  { tmdbId: 693134, mediaType: 'movie', backdropPath: '/24Ov8wnusgnzXwjV1eDm0Lzo5da.jpg', color: '#6e664d', steps: { d: 'S1', t: 'S1', p: 'S1' } }, // Dune: Part Two
  { tmdbId: 496243, mediaType: 'movie', backdropPath: '/hiKmpZMGZsrkA3cdce8a7Dpos1j.jpg', color: '#233635', steps: { d: 'S1', t: 'S1', p: 'S1' } }, // Parasite
];

/** Neutral placeholder (rq-raised) for a poster T2 has not measured yet. */
const PH = '#232327';

/**
 * Supporting posters: ruling 7's 15 titles (the Explore pair's Akira is left out, the pair owns it) plus the
 * 8 pool titles (today's hero drops out through the used set). Colours: spike values where known, else PH until T2.
 */
export const LOVED: LovedEntry[] = [
  { tmdbId: 238, mediaType: 'movie', color: '#1d1919' }, // The Godfather
  { tmdbId: 278, mediaType: 'movie', color: '#0d0101' }, // The Shawshank Redemption
  { tmdbId: 155, mediaType: 'movie', color: '#132130' }, // The Dark Knight
  { tmdbId: 129, mediaType: 'movie', color: '#6f9a9b' }, // Spirited Away
  { tmdbId: 680, mediaType: 'movie', color: '#51413b' }, // Pulp Fiction
  { tmdbId: 157336, mediaType: 'movie', color: '#626364' }, // Interstellar
  { tmdbId: 807, mediaType: 'movie', color: '#3d3328' }, // Se7en
  { tmdbId: 244786, mediaType: 'movie', color: '#15181c' }, // Whiplash
  { tmdbId: 372058, mediaType: 'movie', color: PH }, // Your Name.
  { tmdbId: 1396, mediaType: 'tv', color: PH }, // Breaking Bad
  { tmdbId: 95396, mediaType: 'tv', color: PH }, // Severance
  { tmdbId: 769, mediaType: 'movie', color: PH }, // GoodFellas
  { tmdbId: 335984, mediaType: 'movie', color: PH }, // Blade Runner 2049
  { tmdbId: 27205, mediaType: 'movie', color: PH }, // Inception
  ...HERO_POOL.map((h) => ({ tmdbId: h.tmdbId, mediaType: h.mediaType, color: PH })), // pool titles (T2 sets colours)
];

const key = (mt: string, id: number) => `${mt}:${id}`;
const href = (mt: string, id: number) => `/title/${mt}/${id}`;

/** Day number in WIB (UTC+7), not the server's zone. */
export function wibDay(now: Date = new Date()): number {
  return Math.floor((now.getTime() + 7 * 3600_000) / 86_400_000);
}

/**
 * Today's pool index and the first available entry from there. `have(entry)` says whether the title is in the
 * library. Returns null when none of the 8 is.
 */
export function pickHero<T>(
  now: Date,
  have: (e: HeroPoolEntry) => T | undefined,
  dayOverride?: number,
): { entry: HeroPoolEntry; row: T; index: number } | null {
  const day = dayOverride ?? wibDay(now);
  const n = HERO_POOL.length;
  for (let i = 0; i < n; i++) {
    const index = (((day + i) % n) + n) % n;
    const row = have(HERO_POOL[index]);
    if (row) return { entry: HERO_POOL[index], row, index };
  }
  return null;
}

type Row = { tmdbId: number; mediaType: string; title: string; year: number | null; jellyfinId: string };

const TTL_MS = 10 * 60 * 1000;
let libCache: { at: number; rows: Map<string, Row> } | null = null;

async function libraryRows(): Promise<Map<string, Row>> {
  if (libCache && Date.now() - libCache.at < TTL_MS) return libCache.rows;
  const want = [...HERO_POOL, ...LOVED];
  const rows = await prisma.libraryTitle.findMany({
    where: { OR: want.map((w) => ({ tmdbId: w.tmdbId, mediaType: w.mediaType })) },
    select: { tmdbId: true, mediaType: true, title: true, year: true, jellyfinId: true },
  });
  const map = new Map(rows.filter((r) => r.jellyfinId).map((r) => [key(r.mediaType, r.tmdbId), r]));
  libCache = { at: Date.now(), rows: map };
  return map;
}

export interface CinemaOptions {
  now?: Date;
  /** pool index source override (check script: --day N) */
  day?: number;
  /** tmdb ids to treat as missing from the library (check script: --missing) */
  missing?: ReadonlySet<number>;
}

/**
 * The landing's data. Never throws: a DB failure gives the plain-room hero and empty rows.
 * Order of the `used` set: hero > shelf > pair > strip, so no title appears twice on the page.
 */
export async function getLandingCinemaData(opts: CinemaOptions = {}): Promise<CinemaData> {
  let rows: Map<string, Row>;
  try {
    rows = await libraryRows();
  } catch {
    return { hero: null, shelf: [], pair: null, strip: [] };
  }
  const miss = opts.missing;
  const lookup = (mt: string, id: number) => (miss?.has(id) ? undefined : rows.get(key(mt, id)));

  const used = new Set<string>();
  const pick = pickHero(opts.now ?? new Date(), (e) => lookup(e.mediaType, e.tmdbId), opts.day);
  let hero: CinemaHero | null = null;
  if (pick) {
    const { entry, row } = pick;
    hero = {
      tmdbId: entry.tmdbId, mediaType: entry.mediaType, title: row.title, year: row.year, jellyfinId: row.jellyfinId,
      backdropPath: entry.backdropPath, color: entry.color, steps: entry.steps, href: href(entry.mediaType, entry.tmdbId),
    };
    used.add(key(entry.mediaType, entry.tmdbId));
  }

  const candidates: CinemaPoster[] = [];
  const seen = new Set<string>();
  for (const l of LOVED) {
    const k = key(l.mediaType, l.tmdbId);
    const r = lookup(l.mediaType, l.tmdbId);
    if (!r || seen.has(k)) continue;
    seen.add(k);
    candidates.push({ tmdbId: l.tmdbId, mediaType: l.mediaType, title: r.title, year: r.year, jellyfinId: r.jellyfinId, color: l.color, href: href(l.mediaType, l.tmdbId) });
  }
  const take = (n: number) => {
    const out: CinemaPoster[] = [];
    for (const c of candidates) {
      if (out.length >= n) break;
      const k = key(c.mediaType, c.tmdbId);
      if (used.has(k)) continue;
      used.add(k);
      out.push(c);
    }
    return out;
  };

  const shelf = take(SHELF_SIZE);

  // the pair sits between shelf and strip in the dedupe order; a missing title or a failure means text only
  let pair: CinemaPair | null = null;
  try {
    const p = await getLandingPair(used);
    const ok = p && !miss?.has(p.from.tmdbId) && !miss?.has(p.to.tmdbId);
    if (p && ok) {
      const poster = (f: typeof p.from): CinemaPoster => ({
        tmdbId: f.tmdbId, mediaType: f.mediaType as MediaKind, title: f.title, year: f.year, jellyfinId: f.jellyfinId,
        color: PAIR_COLORS[f.tmdbId] ?? PH, href: href(f.mediaType, f.tmdbId),
      });
      pair = { from: poster(p.from), to: poster(p.to), relationship: p.relationship, reason: p.reason, reasonId: p.reasonId ?? null };
      used.add(key(p.from.mediaType, p.from.tmdbId));
      used.add(key(p.to.mediaType, p.to.tmdbId));
    }
  } catch {
    pair = null;
  }

  const strip = take(STRIP_SIZE);
  return { hero, shelf, pair, strip };
}

/** Placeholder colours of the default Explore pair (spike values); T2 measures the rest. */
const PAIR_COLORS: Record<number, string> = { 149: '#d7cac7', 78: '#3b2826' };
