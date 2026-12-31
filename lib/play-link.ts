/**
 * One rule for every Play / Watch link (PLAN sso-direct-play, "Sign in once", §13).
 *
 * Every link keeps the element it always had: new tab (`target=_blank` + `rel`), its ↗, its "(opens in a new
 * tab)" name and its own label. Only the href changes when the Play handoff is on (`/api/config` `playHandoff`,
 * env PLAY_HANDOFF or cookie surflix_play), so the viewer lands on Jellyfin already signed in:
 *  - a link that opens ONE title: `/api/watch?item=<id>&back=<the page the viewer is on>` (Jellyfin details page);
 *  - a link that opens the Jellyfin HOME: `/api/watch?to=home`.
 * With the handoff off both return the caller's `plain` href untouched.
 *
 * Callers never test the flag themselves: they ask `titlePlayHref` / `homeWatchHref` for the href.
 * Pure (no React), so server code and hooks can share it; `playBack()` only reads `window` when the handoff is
 * on, which needs the client-side config, so it never runs during SSR.
 */
import { WATCH_HOME_URL, playUrl } from '@/lib/jellyfin';

export type PlayConfig = { playHandoff?: boolean } | null | undefined;

/** /api/watch runs `back` through safeNext, which refuses anything over 500 characters */
const BACK_MAX = 400;

/** The page the viewer is on, as the browser shows it (pathname + search; middleware rewrites are invisible). */
export function playBack(): string {
  if (typeof window === 'undefined') return '/';
  const path = window.location.pathname || '/';
  const full = `${path}${window.location.search}`;
  return full.length <= BACK_MAX ? full : path;
}

/** Href for a link that opens one title. `plain` is today's link and is returned untouched when the handoff is off. */
export function titlePlayHref(jellyfinId: string | null | undefined, config: PlayConfig, plain: string): string {
  return config?.playHandoff && jellyfinId ? playUrl(jellyfinId, playBack()) : plain;
}

/** Href for a link that opens the Jellyfin home. `plain` is today's link. */
export function homeWatchHref(config: PlayConfig, plain: string): string {
  return config?.playHandoff ? WATCH_HOME_URL : plain;
}
