/**
 * Data for the cinematic landing (signed-out Home, behind the `landingCinema()` flag).
 * Contract: .geeky/slices/landing-cinematic/PLAN.md §2.2. Curated constants measured offline (T2 writes the
 * numbers); no schema change and no Jellyseerr call on the request path. Server only.
 *
 * - Hero: HERO_POOL (8 titles), pool[day % 8] where `day` is the session pin (random per browser session, set by
 *   HomeV3Page; falls back to the WIB day when no pin is given), walking forward to the first title that is in
 *   LibraryTitle (the credit links to /title/{type}/{id}). None available -> `hero: null` = the plain-room hero (LC-03).
 * - Hero slides (HERO-CAROUSEL-DIRECTION §1): slide 1 = that pick; slides 2 and 3 start at pool `pin+3` and `pin+6`
 *   and walk forward to the next available title not already picked. Fewer available -> fewer slides.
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
  /** null = plain-room hero (no credit, text only); always equal to slides[0] */
  hero: CinemaHero | null;
  /** 0-3 hero slides in rotation order (slide 1 = hero); every one is in the `used` set */
  slides: CinemaHero[];
  /** up to 12 */
  shelf: CinemaPoster[];
  pair: CinemaPair | null;
  /** up to 8; shorter when titles are missing from the library */
  strip: CinemaPoster[];
}

export const SHELF_SIZE = 12;
export const STRIP_SIZE = 8;

// ── HERO_POOL ── measured by scripts/measure-hero-pool.mjs (overscan geometry, as rendered), then checked in headless
// Chrome (worst pixel behind every H1/sub/invite line, text hidden, at 1728x1000, 1440x900, 1280x800, 768x1024, 390x844,
// 375x812). 2027-01-01: all backdrops but Oldboy were re-picked so the subject sits in the right two-thirds and the
// left third is calm, which lets the lightest scrim step carry the text (the old picks needed S2 on desktop). The
// script's BROWSER_FLOOR list holds the one floor still needed (Parasite on phones), so --verify keeps matching.
// Order is the rotation order.
export const HERO_POOL: HeroPoolEntry[] = [
  { tmdbId: 70523, mediaType: 'tv', backdropPath: '/qDxuHO3gP0cvyxZUyLK78Hv1NMY.jpg', color: '#101110', steps: { d: 'S0', t: 'S0', p: 'S0' } }, // Dark
  { tmdbId: 1368337, mediaType: 'movie', backdropPath: '/7Zwuam5U5QRy5Rk1OCsBg63XrpY.jpg', color: '#18222d', steps: { d: 'S0', t: 'S0', p: 'S0' } }, // The Odyssey
  { tmdbId: 872585, mediaType: 'movie', backdropPath: '/tvg1l8w4NVUnLsewAnqOkamHyc.jpg', color: '#593014', steps: { d: 'S0', t: 'S0', p: 'S0' } }, // Oppenheimer
  { tmdbId: 670, mediaType: 'movie', backdropPath: '/rwf5SUTiEsmfkXAgy15R0UtJUtv.jpg', color: '#161122', steps: { d: 'S0', t: 'S0', p: 'S0' } }, // Oldboy
  { tmdbId: 550, mediaType: 'movie', backdropPath: '/y9fcWOqEXYKlDl5k1taGFWrk4kI.jpg', color: '#15120d', steps: { d: 'S0', t: 'S0', p: 'S0' } }, // Fight Club
  { tmdbId: 694, mediaType: 'movie', backdropPath: '/Qnq6aJ65PGKc3YJNjKg3UTlZKu.jpg', color: '#200f0d', steps: { d: 'S0', t: 'S0', p: 'S0' } }, // The Shining
  { tmdbId: 693134, mediaType: 'movie', backdropPath: '/DZ5KkiZmBbnzHnCRouh2P0s9b3.jpg', color: '#583615', steps: { d: 'S0', t: 'S1', p: 'S1' } }, // Dune: Part Two
  { tmdbId: 496243, mediaType: 'movie', backdropPath: '/xzYriUiuPOWHR5fskZzTlWGreUo.jpg', color: '#222e2e', steps: { d: 'S0', t: 'S0', p: 'S1' } }, // Parasite
];

/** Neutral placeholder (rq-raised) for a poster T2 has not measured yet. */
const PH = '#232327';

/**
 * Supporting posters, in shelf order: ruling 7's titles (the Explore pair's Akira is left out, the pair owns it), the
 * 8 pool titles (today's hero drops out through the used set), then INDEX §4's 6 slack titles.
 * Colours = mean of the Jellyfin Primary that is served (scripts/measure-hero-pool.mjs, T2).
 */
export const LOVED: LovedEntry[] = [
  { tmdbId: 238, mediaType: 'movie', color: '#3b2e23' }, // The Godfather
  { tmdbId: 278, mediaType: 'movie', color: '#4e311e' }, // The Shawshank Redemption
  { tmdbId: 155, mediaType: 'movie', color: '#2a3d4d' }, // The Dark Knight
  { tmdbId: 129, mediaType: 'movie', color: '#3a2721' }, // Spirited Away
  { tmdbId: 680, mediaType: 'movie', color: '#78513b' }, // Pulp Fiction
  { tmdbId: 157336, mediaType: 'movie', color: '#54404b' }, // Interstellar
  { tmdbId: 807, mediaType: 'movie', color: '#1a1515' }, // Se7en
  { tmdbId: 244786, mediaType: 'movie', color: '#373837' }, // Whiplash
  { tmdbId: 372058, mediaType: 'movie', color: '#4890b5' }, // Your Name.
  { tmdbId: 1396, mediaType: 'tv', color: '#767152' }, // Breaking Bad
  { tmdbId: 95396, mediaType: 'tv', color: '#8c9484' }, // Severance
  { tmdbId: 769, mediaType: 'movie', color: '#262323' }, // GoodFellas
  { tmdbId: 335984, mediaType: 'movie', color: '#413534' }, // Blade Runner 2049
  { tmdbId: 27205, mediaType: 'movie', color: '#3e535b' }, // Inception
  { tmdbId: 70523, mediaType: 'tv', color: '#78664d' }, // Dark
  { tmdbId: 1368337, mediaType: 'movie', color: '#594b44' }, // The Odyssey
  { tmdbId: 872585, mediaType: 'movie', color: '#60250e' }, // Oppenheimer
  { tmdbId: 670, mediaType: 'movie', color: '#301f16' }, // Oldboy
  { tmdbId: 550, mediaType: 'movie', color: '#9a848b' }, // Fight Club
  { tmdbId: 694, mediaType: 'movie', color: '#b1a3a4' }, // The Shining
  { tmdbId: 693134, mediaType: 'movie', color: '#9d3b0b' }, // Dune: Part Two
  { tmdbId: 496243, mediaType: 'movie', color: '#373d37' }, // Parasite
  { tmdbId: 424, mediaType: 'movie', color: '#221f1e' }, // Schindler's List
  { tmdbId: 122, mediaType: 'movie', color: '#665a47' }, // The Lord of the Rings: The Return of the King
  { tmdbId: 31911, mediaType: 'tv', color: '#796d61' }, // Fullmetal Alchemist: Brotherhood
  { tmdbId: 13, mediaType: 'movie', color: '#dbd7d7' }, // Forrest Gump
  { tmdbId: 324857, mediaType: 'movie', color: '#657d99' }, // Spider-Man: Into the Spider-Verse
  { tmdbId: 1399, mediaType: 'tv', color: '#48575e' }, // Game of Thrones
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

/** Pool starts of the hero slides, relative to the pin (a stride of 3 is coprime with 8, so a spread). */
export const SLIDE_OFFSETS = [0, 3, 6] as const;

/**
 * Up to 3 slides: each starts at `pin + offset` and walks forward to the first available entry not yet picked.
 * Slide 1 is exactly pickHero()'s result.
 */
export function pickHeroSlides<T>(
  now: Date,
  have: (e: HeroPoolEntry) => T | undefined,
  dayOverride?: number,
): { entry: HeroPoolEntry; row: T; index: number }[] {
  const day = dayOverride ?? wibDay(now);
  const n = HERO_POOL.length;
  const out: { entry: HeroPoolEntry; row: T; index: number }[] = [];
  const taken = new Set<number>();
  for (const off of SLIDE_OFFSETS) {
    for (let i = 0; i < n; i++) {
      const index = (((day + off + i) % n) + n) % n;
      if (taken.has(index)) continue;
      const row = have(HERO_POOL[index]);
      if (!row) continue;
      taken.add(index);
      out.push({ entry: HERO_POOL[index], row, index });
      break;
    }
  }
  return out;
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
    return { hero: null, slides: [], shelf: [], pair: null, strip: [] };
  }
  const miss = opts.missing;
  const lookup = (mt: string, id: number) => (miss?.has(id) ? undefined : rows.get(key(mt, id)));

  const used = new Set<string>();
  const slides: CinemaHero[] = pickHeroSlides(opts.now ?? new Date(), (e) => lookup(e.mediaType, e.tmdbId), opts.day).map(
    ({ entry, row }) => {
      used.add(key(entry.mediaType, entry.tmdbId));
      return {
        tmdbId: entry.tmdbId, mediaType: entry.mediaType, title: row.title, year: row.year, jellyfinId: row.jellyfinId,
        backdropPath: entry.backdropPath, color: entry.color, steps: entry.steps, href: href(entry.mediaType, entry.tmdbId),
      };
    },
  );
  const hero = slides[0] ?? null;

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
  return { hero, slides, shelf, pair, strip };
}

/** Placeholder colours of the default Explore pair (Jellyfin Primary mean, scripts/measure-hero-pool.mjs). */
const PAIR_COLORS: Record<number, string> = {
  149: '#c9bdbe', // Akira
  78: '#55453c', // Blade Runner
};
