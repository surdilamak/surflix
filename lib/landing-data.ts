/**
 * Data for the landing (server component): library numbers, posters, one real connection that
 * changes on each visit, and the titles used in each section.
 * Pure DB read (no LLM). The film list is cached for 10 minutes; the connection pick is randomized per request.
 */
import { prisma } from '@/lib/db';
import { exploreStats, libraryIndex, listConnectedFilms, listSagas, type ExplorePair } from '@/lib/connections';

export interface LandingFilm {
  tmdbId: number;
  mediaType: string;
  title: string;
  year: number | null;
  jellyfinId: string;
  count: number;
}

/** One saga for the small "watch order" graphic on the landing. */
export interface LandingSaga {
  id: string;
  name: string;
  titles: LandingFilm[];
}

export interface LandingPair {
  /** the referencing film (the newer one) */
  from: LandingFilm;
  /** the referenced film */
  to: LandingFilm;
  relationship: string;
  reason: string;
  reasonId?: string;
}

const TTL_MS = 10 * 60 * 1000;
const CINEMATIC = new Set(['homage', 'inspired', 'visual', 'remake']);
let cache: { at: number; films: LandingFilm[]; pairs: LandingPair[]; saga: LandingSaga | null } | null = null;

async function connected() {
  if (cache && Date.now() - cache.at < TTL_MS) return cache;

  const all = await listConnectedFilms();
  const films: LandingFilm[] = [];
  const pairs: LandingPair[] = [];
  const seen = new Set<string>();
  const key = (mt: string, id: number) => `${mt}:${id}`;

  for (const f of all) {
    if (!f.jellyfinId) continue;
    const self: LandingFilm = {
      tmdbId: f.tmdbId, mediaType: f.mediaType, title: f.title, year: f.year, jellyfinId: f.jellyfinId, count: f.count,
    };
    films.push(self);

    for (const r of f.refs) {
      if (!r.jellyfinId || !r.reasonEn || !CINEMATIC.has(r.relationship)) continue;
      const other: LandingFilm = {
        tmdbId: r.tmdbId, mediaType: r.mediaType, title: r.title, year: r.year, jellyfinId: r.jellyfinId, count: 0,
      };
      const [from, to] = r.direction === 'out' ? [self, other] : [other, self];
      const k = `${key(from.mediaType, from.tmdbId)}>${key(to.mediaType, to.tmdbId)}`;
      if (seen.has(k)) continue;
      seen.add(k);
      pairs.push({ from, to, relationship: r.relationship, reason: r.reasonEn, reasonId: r.reason });
    }
  }
  // one saga whose posters are all available, for the small Watch order graphic
  const sagas = await listSagas(6).catch(() => []);
  const pick = sagas.find((x) => x.entries.filter((e) => e.jellyfinId).length >= 4) ?? null;
  const saga: LandingSaga | null = pick
    ? {
        id: pick.id,
        name: pick.name,
        titles: pick.entries
          .filter((e) => e.jellyfinId)
          .slice(0, 4)
          .map((e) => ({
            tmdbId: e.tmdbId ?? 0,
            mediaType: e.mediaType ?? 'movie',
            title: e.title,
            year: e.year,
            jellyfinId: e.jellyfinId as string,
            count: e.count,
          })),
      }
    : null;

  return (cache = { at: Date.now(), films, pairs, saga });
}

async function libraryFilm(tmdbId: number): Promise<LandingFilm | null> {
  const t = await prisma.libraryTitle.findUnique({ where: { tmdbId_mediaType: { tmdbId, mediaType: 'movie' } } });
  return t ? { tmdbId: t.tmdbId, mediaType: t.mediaType, title: t.title, year: t.year, jellyfinId: t.jellyfinId, count: 0 } : null;
}

let statsCache: { at: number; movies: number; series: number; mapped: number } | null = null;

async function libraryStats() {
  if (statsCache && Date.now() - statsCache.at < 5 * 60 * 1000) return statsCache;
  const [movies, series, index] = await Promise.all([
    prisma.libraryTitle.count({ where: { mediaType: 'movie' } }),
    prisma.libraryTitle.count({ where: { mediaType: 'tv' } }),
    libraryIndex(),
  ]);
  return (statsCache = { at: Date.now(), movies, series, mapped: index.filter((r) => r[4] > 0).length });
}

export async function getLandingData() {
  const [{ movies, series, mapped }, { films, pairs, saga }] = await Promise.all([libraryStats(), connected()]);

  // 2001 opens the Streaming mosaic (a single subject in the center, reads as tile pieces).
  const showcase = (await libraryFilm(62)) ?? films[0] ?? null;
  // Demo film for the Request flow (Dune: Part Two), fallback: the first film.
  const demo = (await libraryFilm(693134)) ?? films[1] ?? films[0] ?? null;
  const spotlight = pairs.length ? pairs[Math.floor(Math.random() * pairs.length)] : null;

  return {
    stats: { movies, series, mapped },
    hero: films.slice(0, 30),
    gallery: films.length >= 50 ? films.slice(30, 50) : films.slice(0, 20),
    showcase,
    demo,
    spotlight,
    saga,
  };
}

// ── Landing v2 (IA stage 2, Figma 73:3481 / 73:3633) ──────────────────────────────────────────────

/** Preferred titles per slot (Figma 73:3481); a slot whose title is not in the library falls back. */
const V2_HERO = [78, 693134, 348, 402431, 149, 872585]; // Blade Runner, Dune: Part Two, Alien, Wicked, Akira, Oppenheimer
const V2_WATCH: Array<[number, string]> = [[792307, 'movie'], [666277, 'movie'], [95396, 'tv'], [126308, 'tv']]; // Poor Things, Past Lives, Severance, Shōgun
const V2_BROWSE = [549509, 1064213, 937287, 426063]; // The Brutalist, Anora, Challengers, Nosferatu
/** The Explore door window: Akira borrows the look of Blade Runner (an approved `visual` row). */
const V2_PAIR = { from: 149, to: 78 };

export interface LandingV2Data {
  stats: { movies: number; series: number; mapped: number | null };
  hero: LandingFilm[];
  watch: LandingFilm[];
  browse: LandingFilm[];
  /** a real approved connection with both titles in the library, or null (the window is then left out) */
  pair: { from: LandingFilm; to: LandingFilm; relationship: string; reason?: string | null; reasonId?: string | null } | null;
}

/**
 * Data for landing v2: library counts, poster slots and one real connection. Every poster is a title
 * that is in the library; a preferred title that is missing is replaced by a connected film that is
 * not used elsewhere on the page, so no title repeats across the hero and the Watch / Browse doors.
 */
export async function getLandingV2Data(): Promise<LandingV2Data> {
  const [{ movies, series }, { films, pairs }, explore] = await Promise.all([
    libraryStats(),
    connected(),
    exploreStats().catch(() => null),
  ]);

  const wanted: Array<[number, string]> = [...V2_HERO.map((id) => [id, 'movie'] as [number, string]), ...V2_WATCH, ...V2_BROWSE.map((id) => [id, 'movie'] as [number, string])];
  const rows = await prisma.libraryTitle.findMany({
    where: { OR: wanted.map(([tmdbId, mediaType]) => ({ tmdbId, mediaType })) },
  });
  const found = new Map(rows.map((t) => [`${t.mediaType}:${t.tmdbId}`, { tmdbId: t.tmdbId, mediaType: t.mediaType, title: t.title, year: t.year, jellyfinId: t.jellyfinId, count: 0 } as LandingFilm]));

  const used = new Set<string>();
  const spare = films.filter((f) => f.jellyfinId);
  const fill = (slots: Array<[number, string]>) =>
    slots.map(([id, mt]) => {
      const hit = found.get(`${mt}:${id}`);
      if (hit && !used.has(`${mt}:${id}`)) {
        used.add(`${mt}:${id}`);
        return hit;
      }
      return null;
    });
  const hero = fill(V2_HERO.map((id) => [id, 'movie']));
  const watch = fill(V2_WATCH);
  const browse = fill(V2_BROWSE.map((id) => [id, 'movie']));
  // second pass: fill the gaps with connected films not used yet
  const patch = (list: Array<LandingFilm | null>) =>
    list
      .map((f) => {
        if (f) return f;
        const s = spare.find((x) => !used.has(`${x.mediaType}:${x.tmdbId}`));
        if (!s) return null;
        used.add(`${s.mediaType}:${s.tmdbId}`);
        return s;
      })
      .filter((f): f is LandingFilm => !!f);

  const exact = pairs.find((p) => p.from.tmdbId === V2_PAIR.from && p.to.tmdbId === V2_PAIR.to && p.from.mediaType === 'movie' && p.to.mediaType === 'movie');
  const pick = exact ?? pairs.find((p) => p.relationship === 'visual') ?? pairs[0] ?? null;

  return {
    stats: { movies, series, mapped: explore?.counts?.titlesWithConnections ?? null },
    hero: patch(hero),
    watch: patch(watch),
    browse: patch(browse),
    // the curated reason (EN / ID) is the IA v3 spotlight heading; never a sentence written here
    pair: pick ? { from: pick.from, to: pick.to, relationship: pick.relationship, reason: pick.reason ?? null, reasonId: pick.reasonId ?? null } : null,
  };
}

/**
 * The Explore pair for the cinematic landing: the approved `visual` row V2_PAIR (Akira > Blade Runner), else the first
 * cinematic row (homage / inspired / visual / remake) with both titles in the library and neither in `exclude`
 * (keys `mediaType:tmdbId`), else null (the band then shows text only).
 */
export async function getLandingPair(exclude: ReadonlySet<string> = new Set()): Promise<LandingPair | null> {
  const { pairs } = await connected();
  const k = (f: LandingFilm) => `${f.mediaType}:${f.tmdbId}`;
  const free = (p: LandingPair) => !exclude.has(k(p.from)) && !exclude.has(k(p.to));
  const exact = pairs.find((p) => p.from.tmdbId === V2_PAIR.from && p.to.tmdbId === V2_PAIR.to && p.from.mediaType === 'movie' && p.to.mediaType === 'movie');
  if (exact && free(exact)) return exact;
  return pairs.find((p) => p.relationship === 'visual' && free(p)) ?? pairs.find(free) ?? null;
}

/** The longest short reason the Explore door shows under its fact (SITEWIDE-DIRECTION §5.4). */
const EXPLORE_REASON_MAX = 160;

/**
 * Explore door 1's pair (SITEWIDE-DIRECTION §5.4): an approved homage / inspired / visual / remake row with both titles
 * in the library, an English reason of at most 160 characters, and neither title from the landing's pair (V2_PAIR). Picked per day
 * (day index mod the candidates, UTC), so it rotates without a cookie. Null when nothing qualifies.
 */
export async function getExplorePair(now = Date.now()): Promise<ExplorePair | null> {
  const { pairs } = await connected();
  // neither title of the landing's pair (Akira, Blade Runner), so the two pages never repeat a poster
  const landingFilm = (f: LandingFilm) => f.mediaType === 'movie' && (f.tmdbId === V2_PAIR.from || f.tmdbId === V2_PAIR.to);
  const isLanding = (p: LandingPair) => landingFilm(p.from) || landingFilm(p.to);
  const list = pairs
    .filter((p) => !isLanding(p) && p.reason && p.reason.length <= EXPLORE_REASON_MAX)
    .sort((a, b) => `${a.from.mediaType}:${a.from.tmdbId}>${a.to.mediaType}:${a.to.tmdbId}`.localeCompare(`${b.from.mediaType}:${b.from.tmdbId}>${b.to.mediaType}:${b.to.tmdbId}`));
  if (!list.length) return null;
  const p = list[Math.floor(now / 86_400_000) % list.length];
  const poster = (f: LandingFilm) => ({ tmdbId: f.tmdbId, mediaType: f.mediaType, title: f.title, jellyfinId: f.jellyfinId, year: f.year });
  return { from: poster(p.from), to: poster(p.to), relationship: p.relationship, reasonEn: p.reason, reason: p.reasonId ?? null };
}
