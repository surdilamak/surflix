/**
 * Contract for the title page `/title/{movie|tv}/{id}` (TITLE-PAGE-PLAN.md §2).
 * The loader `getTitlePage()` (wave 2) returns `TitlePageData`; the server components read it.
 *
 * Jellyseerr facts the loader relies on. The spike on the real server has NOT been run yet:
 * these three come from the upstream source (fallenbagel/jellyseerr, branch `develop`) and stay
 * UNVERIFIED UNTIL THE UNRAID CHECK (commands in the T1 report). Do not build on them as proven.
 *
 *  1. `mediaInfo.seasons` shape (UNVERIFIED): `GET /api/v1/tv/{id}` returns `mediaInfo.seasons` as
 *     `{ id, seasonNumber, status, createdAt, updatedAt }[]` (status 1 unknown, 2 pending, 3 processing,
 *     4 partially available, 5 available), next to the TMDB list `seasons[]` (`seasonNumber`, `episodeCount`,
 *     `name`, `airDate`). `mediaInfo` is absent when Jellyseerr has no Media row for the title. Season 0 exists.
 *  2. `?language=id` (UNVERIFIED): TMDB then returns Indonesian `overview`, `tagline` and `genres[].name`;
 *     when the Indonesian overview is empty Jellyseerr falls back to English.
 *  3. Unknown id (UNVERIFIED): `GET /api/v1/movie/99999999` answers HTTP 500 (not 404) in the source
 *     (`next({ status: 500 })`), so "unknown id" must be told apart from "Jellyseerr down" with `ping()`.
 */

export type TitleType = 'movie' | 'tv';

/** Raw shape of one `mediaInfo.seasons[]` entry (unverified, see header fact 1). */
export interface JellyseerrSeasonStatus {
  seasonNumber: number;
  /** 1 unknown, 2 pending, 3 processing, 4 partially available, 5 available */
  status: 1 | 2 | 3 | 4 | 5;
}

export interface SeasonRow {
  number: number;
  episodes: number | null;
  status: 'ready' | 'partly' | 'busy' | 'none' | null; // null = unknown
}

export interface ConnectionRow {
  type: TitleType;
  tmdbId: number;
  title: string;
  year: number | null;
  jellyfinId: string | null;
  relationship: string;
  kind: string | null;
  direction: 'out' | 'in';
  reason: string; // in the page language
}

export interface SagaStrip {
  id: string;
  name: string;
  position: number;
  total: number;
  around: {
    type: TitleType | null;
    tmdbId: number | null;
    title: string;
    year: number;
    jellyfinId: string | null;
    here: boolean;
    n: number;
  }[];
}

export interface TitleDetails {
  type: TitleType;
  tmdbId: number;
  title: string;
  year: number | null;
  releaseDate: string | null;
  runtime: number | null;
  genres: string[];
  score: { tmdb?: number; imdb?: number };
  tagline: string | null;
  overview: string | null;
  posterPath: string | null;
  backdropPath: string | null;
  director: string | null;
  creators: string[] | null;
  cast: string[]; // first 8
  studio: string[];
  network: string[];
  seasonsCount: number | null;
  episodesCount: number | null;
  seasons: SeasonRow[] | null; // null -> summary line
  jsStatus: number | null;
  inLibrary: boolean;
  jellyfinId: string | null;
  houseRuleBlocked: boolean;
  connections: { total: number; top: ConnectionRow[] };
  saga: SagaStrip | null;
}

export type TitlePageData =
  | { kind: 'ok'; details: TitleDetails }
  | {
      kind: 'partial'; // source down, title known
      details: Pick<
        TitleDetails,
        'type' | 'tmdbId' | 'title' | 'year' | 'posterPath' | 'inLibrary' | 'jellyfinId' | 'connections' | 'saga'
      >;
    }
  | { kind: 'down' } // source down, title unknown
  | { kind: 'notFound' };

/** `closed` field added to GET /api/requests/open (requester only). */
export interface ClosedRequest {
  status: 'REJECTED' | 'FAILED';
  adminNote: string | null;
}
