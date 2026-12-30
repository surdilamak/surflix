/**
 * Loader for the title page `/title/{movie|tv}/{id}` (TITLE-PAGE-PLAN.md §2, T5).
 * `getTitlePage(type, id, lang)` -> `TitlePageData` (lib/title-page-types.ts). Server only.
 *
 * One Jellyseerr detail (via `getDetailCached`, 4 s budget) plus local reads (LibraryTitle, connections, saga).
 * Errors: detail fails -> `ping()` (cached ~10 s) tells an unknown id (Jellyseerr answers 500) from a source that is down.
 * `notFound` only when Jellyseerr is up, the detail misses twice and there is no LibraryTitle and no Request row.
 * Known locally (library or a request) -> `partial`; nothing known and Jellyseerr down -> `down`.
 *
 * Season shape is coded to the UPSTREAM Jellyseerr shape and is UNVERIFIED until the Unraid spike:
 * any missing or partial season data gives `seasons: null` (the page then shows the summary line).
 */

import { prisma } from '@/lib/db';
import { jellyseerr } from '@/lib/jellyseerr';
import { getApprovedConnections, sagaHere } from '@/lib/connections';
import { getDetailCached, getTitleFacts, type DetailLang } from '@/lib/title-facts';
import { isHouseRuleBlocked, originCountriesOf } from '@/lib/house-rule';
import type {
  ConnectionRow,
  SagaStrip,
  SeasonRow,
  TitleDetails,
  TitlePageData,
  TitleType,
} from '@/lib/title-page-types';

export const DETAIL_TIMEOUT_MS = 4000;
const FACTS_TIMEOUT_MS = 2000;
const PING_TIMEOUT_MS = 2000;
const TTL_OK = 30 * 60 * 1000; // same as the raw detail cache, so jsStatus stays reasonably fresh
const TTL_NOT_FOUND = 60 * 1000;
const MAX = 300;
/** notFound entries live in their own small map so a walk over random ids cannot evict real `ok` pages */
const MAX_NOT_FOUND = 200;
const PING_TTL = 10 * 1000;

const cache = new Map<string, { data: TitlePageData; expiresAt: number }>();
const notFoundCache = new Map<string, { data: TitlePageData; expiresAt: number }>();
let pingCache: { up: boolean; expiresAt: number } | null = null;

/** `jellyseerr.ping()` with a 2 s budget, remembered for ~10 s so a burst of misses does not become a burst of pings */
async function pingCached(): Promise<boolean> {
  if (pingCache && pingCache.expiresAt > Date.now()) return pingCache.up;
  const r = await within(jellyseerr.ping(), PING_TIMEOUT_MS);
  const up = r === true;
  pingCache = { up, expiresAt: Date.now() + PING_TTL };
  return up;
}
const inflight = new Map<string, Promise<TitlePageData>>();

const TIMED_OUT = Symbol('timeout');
async function within<T>(p: Promise<T>, ms: number): Promise<T | typeof TIMED_OUT> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const timer = new Promise<typeof TIMED_OUT>((r) => {
    t = setTimeout(() => r(TIMED_OUT), ms);
  });
  try {
    return await Promise.race([p, timer]);
  } finally {
    if (t) clearTimeout(t);
  }
}

const yearOf = (d: string | null | undefined): number | null => {
  const y = d ? parseInt(String(d).slice(0, 4), 10) : NaN;
  return Number.isFinite(y) ? y : null;
};

const STATUS_MAP: Record<number, SeasonRow['status']> = { 1: 'none', 2: 'busy', 3: 'busy', 4: 'partly', 5: 'ready' };

/**
 * Regular seasons (no season 0) merged with `mediaInfo.seasons`. Returns null when any regular season has no
 * usable status (or the lists are missing), so the page falls back to the summary line.
 */
export function mapSeasons(detail: any): SeasonRow[] | null {
  const tmdb: any[] = Array.isArray(detail?.seasons) ? detail.seasons : [];
  const statuses: any[] = Array.isArray(detail?.mediaInfo?.seasons) ? detail.mediaInfo.seasons : [];
  const regular = tmdb.filter((s) => Number.isInteger(s?.seasonNumber) && s.seasonNumber > 0);
  if (!regular.length || !statuses.length) return null;
  const byNumber = new Map<number, number>();
  for (const s of statuses) {
    if (Number.isInteger(s?.seasonNumber) && Number.isInteger(s?.status)) byNumber.set(s.seasonNumber, s.status);
  }
  const rows: SeasonRow[] = [];
  for (const s of regular.sort((a, b) => a.seasonNumber - b.seasonNumber)) {
    const st = STATUS_MAP[byNumber.get(s.seasonNumber) as number];
    if (!st) return null;
    const eps = typeof s.episodeCount === 'number' && s.episodeCount >= 0 ? s.episodeCount : null;
    rows.push({ number: s.seasonNumber, episodes: eps, status: st });
  }
  return rows;
}

/** Top 3 edges of the approved map plus the total, with `reason` in the page language. */
async function loadConnections(type: TitleType, id: number, lang: DetailLang): Promise<{ total: number; top: ConnectionRow[] }> {
  try {
    const { nodes, edges } = await getApprovedConnections(id, type);
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const top: ConnectionRow[] = [];
    for (const e of edges) {
      if (top.length >= 3) break;
      const n = byId.get(e.to);
      if (!n || !n.title) continue;
      top.push({
        type: n.mediaType === 'tv' ? 'tv' : 'movie',
        tmdbId: n.tmdbId,
        title: n.title,
        year: n.year,
        jellyfinId: n.jellyfinId,
        relationship: e.relationship,
        kind: e.kind,
        direction: e.direction,
        reason: lang === 'en' ? e.reasonEn || e.reason : e.reason,
      });
    }
    return { total: edges.length, top };
  } catch (err) {
    console.error('[title-page] connections failed:', (err as Error).message);
    return { total: 0, top: [] };
  }
}

async function loadSaga(title: string, year: number | null): Promise<SagaStrip | null> {
  if (!title) return null;
  try {
    const s = await sagaHere(title, year, 5);
    if (!s) return null;
    const hereAt = s.around.findIndex((a) => a.here);
    return {
      id: s.id,
      name: s.name,
      position: s.position,
      total: s.total,
      around: s.around.map((a, i) => ({
        type: a.mediaType === 'tv' ? 'tv' : a.mediaType === 'movie' ? 'movie' : null,
        tmdbId: a.tmdbId,
        title: a.title,
        year: a.year,
        jellyfinId: a.jellyfinId,
        here: a.here,
        n: s.position + (i - Math.max(hereAt, 0)),
      })),
    };
  } catch (err) {
    console.error('[title-page] saga failed:', (err as Error).message);
    return null;
  }
}

async function build(type: TitleType, id: number, lang: DetailLang, retry: boolean, knownUp = false): Promise<TitlePageData> {
  const started = Date.now();
  const [lib, detailRes] = await Promise.all([
    prisma.libraryTitle.findUnique({ where: { tmdbId_mediaType: { tmdbId: id, mediaType: type } } }).catch(() => null),
    within(getDetailCached(type, id, lang, { retryMiss: retry }), DETAIL_TIMEOUT_MS),
  ]);
  const detail = detailRes === TIMED_OUT ? null : detailRes;

  if (!detail) {
    // 500 for an unknown id and "source down" look the same: ask the health endpoint (once; the re-run is told)
    const up = detailRes === TIMED_OUT ? false : knownUp || (await pingCached());
    if (up) {
      // the miss may be a cached failure from an outage that just ended: ask Jellyseerr once more
      if (!retry && detailRes !== TIMED_OUT) return build(type, id, lang, true, true);
    }

    // a title we know locally (library row or any Request row) is never "not found": a TMDB blip behind a
    // healthy Jellyseerr looks exactly like an unknown id, so only a title with no local trace is a 404
    const req = lib
      ? null
      : await prisma.request
          .findFirst({ where: { tmdbId: id, mediaType: type }, orderBy: { requestedAt: 'desc' } })
          .catch(() => null);
    if (up && !lib && !req) return { kind: 'notFound' };

    let title = lib?.title ?? '';
    let year = lib?.year ?? null;
    let posterPath: string | null = null;
    if (!title && req) {
      title = req.title;
      year = yearOf(req.releaseDate);
      posterPath = req.posterPath ?? null;
    }
    if (!title) return { kind: 'down' };
    const [connections, saga] = await Promise.all([loadConnections(type, id, lang), loadSaga(title, year)]);
    return {
      kind: 'partial',
      details: { type, tmdbId: id, title, year, posterPath, inLibrary: !!lib, jellyfinId: lib?.jellyfinId ?? null, connections, saga },
    };
  }

  const releaseDate: string | null = (type === 'movie' ? detail.releaseDate : detail.firstAirDate) || null;
  const year = lib?.year ?? yearOf(releaseDate);
  const title: string = lib?.title || detail.title || detail.name || '';
  const left = Math.max(500, DETAIL_TIMEOUT_MS - (Date.now() - started));

  const [connections, saga, factsRes] = await Promise.all([
    loadConnections(type, id, lang),
    loadSaga(title, year),
    within(getTitleFacts(type, id, lang), Math.min(FACTS_TIMEOUT_MS, left)).catch(() => null),
  ]);
  const facts = factsRes === TIMED_OUT ? null : factsRes;

  const crew: Array<{ job?: string; name: string }> = detail.credits?.crew || [];
  const directors = crew.filter((c) => c.job === 'Director' || c.job === 'Series Director').map((c) => c.name);
  const names = (list: any, n: number): string[] =>
    (Array.isArray(list) ? list : []).map((x: any) => x?.name).filter((x: unknown): x is string => typeof x === 'string' && !!x).slice(0, n);
  const runtime = type === 'movie' ? detail.runtime : detail.episodeRunTime?.[0];
  const score: TitleDetails['score'] = {};
  if (facts?.scores.tmdb) score.tmdb = facts.scores.tmdb.value;
  else if (typeof detail.voteAverage === 'number' && detail.voteAverage > 0) score.tmdb = detail.voteAverage;
  if (facts?.scores.imdb) score.imdb = facts.scores.imdb.value;
  const js = detail.mediaInfo?.status;

  const details: TitleDetails = {
    type,
    tmdbId: id,
    title,
    year,
    releaseDate,
    runtime: typeof runtime === 'number' && runtime > 0 ? runtime : null,
    genres: names(detail.genres, 4),
    score,
    tagline: detail.tagline || null,
    overview: detail.overview || null,
    posterPath: detail.posterPath ?? null,
    backdropPath: detail.backdropPath ?? null,
    director: directors.length ? directors.slice(0, 2).join(', ') : null,
    creators: type === 'tv' ? names(detail.createdBy, 3) : null,
    cast: names(detail.credits?.cast, 8),
    studio: names(detail.productionCompanies, 3),
    network: type === 'tv' ? names(detail.networks, 3) : [],
    seasonsCount: type === 'tv' && Number.isFinite(Number(detail.numberOfSeasons)) ? Number(detail.numberOfSeasons) : null,
    episodesCount: type === 'tv' && Number.isFinite(Number(detail.numberOfEpisodes)) ? Number(detail.numberOfEpisodes) : null,
    seasons: type === 'tv' ? mapSeasons(detail) : null,
    jsStatus: typeof js === 'number' ? js : null,
    inLibrary: !!lib,
    jellyfinId: lib?.jellyfinId ?? null,
    houseRuleBlocked: isHouseRuleBlocked(originCountriesOf(detail)),
    connections,
    saga,
  };
  return { kind: 'ok', details };
}

/**
 * @param opts.retry  "Try again": skip a cached failure and a cached notFound.
 */
export function getTitlePage(
  type: TitleType,
  id: number,
  lang: DetailLang = 'en',
  opts: { retry?: boolean } = {},
): Promise<TitlePageData> {
  if ((type !== 'movie' && type !== 'tv') || !Number.isInteger(id) || id <= 0) return Promise.resolve({ kind: 'notFound' });
  const key = `${type}-${id}-${lang}`;
  const hit = cache.get(key) ?? notFoundCache.get(key);
  if (hit && hit.expiresAt > Date.now() && !(opts.retry && hit.data.kind !== 'ok')) return Promise.resolve(hit.data);
  // a retry never joins a non-retry build (which may be reading a cached failure)
  const flightKey = opts.retry ? `${key}#retry` : key;
  let p = inflight.get(flightKey);
  if (!p) {
    p = build(type, id, lang, !!opts.retry)
      .catch((err): TitlePageData => {
        console.error('[title-page] failed:', (err as Error).message);
        return { kind: 'down' };
      })
      .then((data) => {
        // only a good page and a confirmed unknown id are cached; partial/down must be retryable at once
        if (data.kind === 'ok') {
          if (cache.size >= MAX) cache.delete(cache.keys().next().value as string);
          cache.set(key, { data, expiresAt: Date.now() + TTL_OK });
        } else if (data.kind === 'notFound') {
          if (notFoundCache.size >= MAX_NOT_FOUND) notFoundCache.delete(notFoundCache.keys().next().value as string);
          notFoundCache.set(key, { data, expiresAt: Date.now() + TTL_NOT_FOUND });
        }
        return data;
      })
      .finally(() => inflight.delete(flightKey));
    inflight.set(flightKey, p);
  }
  return p;
}
