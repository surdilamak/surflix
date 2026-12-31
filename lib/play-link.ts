/**
 * One rule for every Play / Watch link (PLAN sso-direct-play, "Play everywhere").
 *
 *  - A link that opens ONE title: with the handoff on (`/api/config` `playHandoff`, env PLAY_HANDOFF or cookie
 *    surflix_play) it is `/api/watch?item=<id>&back=<the page the viewer is on>`, opened in the SAME tab, named
 *    "Play {title}", no ↗. With the handoff off it is exactly today's link (the caller's `plain` href).
 *  - A link that opens the Jellyfin HOME: `/api/watch?to=home` with the handoff on (still a new tab, like the
 *    bar's Watch ↗); off, today's link.
 *
 * Callers never test the flag themselves: they ask `titlePlayHref` / `homeWatchHref` for the href and
 * `isSameTabPlay(href)` for how to render it, so every place decides the same way.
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

/** True for a handoff Play link: render it in the same tab, without ↗ and without "(opens in a new tab)". */
export function isSameTabPlay(href: string | null | undefined): boolean {
  return typeof href === 'string' && href.startsWith('/api/watch?item=');
}
