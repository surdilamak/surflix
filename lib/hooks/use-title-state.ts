/**
 * useTitleState: what can a visitor do with this title right now? One answer for every Hub surface
 * that offers an action (detail modal, trending hero), so they never disagree.
 *
 *  - 'available'  Jellyseerr status 5 or 4, or the title is in the LibraryTitle snapshot (`inLibrary` from
 *                 GET /api/requests/open; the snapshot wins over Jellyseerr) -> Watch (watchHref deep-links
 *                 into Jellyfin when the snapshot knows the item, otherwise the Jellyfin home)
 *  - 'mine'       the signed-in viewer has an open Surflix request on it, or just requested it from this
 *                 browser (useRequested) -> You requested this (link to My requests)
 *  - 'follow'     someone else has an open Surflix request -> Notify me when it's ready / You'll be notified
 *  - 'processing' Jellyseerr status 3 without a Surflix request -> Downloading (disabled)
 *  - 'requested'  Jellyseerr status 2 without a Surflix request -> Already requested (disabled)
 *  - 'none'       -> Request
 *  - 'checking'   while the open-request lookup runs, so a Request button does not flash first
 *
 * `page` is the finer state the title page shows (TITLE-PAGE-PLAN.md §1.6). It never changes `state`, so the
 * quick-look and the trending hero behave exactly as before; it only splits some of `state`'s values:
 *  - 'partly'     `state` is 'available' and Jellyseerr says 4 (a series with some episodes)
 *  - 'declined'   `state` is 'none' and the signed-in viewer's OWN newest request was REJECTED (`closed`
 *                 from GET /api/requests/open, requester only); the note is in `closed.adminNote`
 *  - 'delayed'    the same, FAILED
 *  - 'soon'       `state` is 'none' and the release date is after today (still requestable, plan Q5)
 * `openStatus` is the status of the open Surflix request (chip and track for 'mine' and 'follow').
 *
 * `following` comes from GET /api/requests/open in every state, including a title busy in Jellyseerr only
 * (the route sets it without an open Surflix request), so no second lookup is needed.
 *
 * The open-request lookup (GET /api/requests/open) runs again when the viewer signs in or out,
 * because `following` and `mine` depend on who is looking.
 * The server blocks the same duplicates (POST /api/request), this only keeps people from trying.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAppConfig } from './use-app-config';
import { watchUrl } from '@/lib/jellyfin';
import { isSameTabPlay, titlePlayHref } from '@/lib/play-link';
import { useViewer } from '@/components/connections/viewer-provider';
import { useRequested } from './use-requested';
import type { JellyseerrMediaItem } from '@/lib/jellyseerr';
import type { ClosedRequest } from '@/lib/title-page-types';

// Jellyseerr media status (see JELLYSEERR_STATUS in lib/jellyseerr.ts; not imported so the server
// client does not end up in the browser bundle)
const PENDING = 2;
const PROCESSING = 3;
const PARTIALLY_AVAILABLE = 4;
const AVAILABLE = 5;

export type TitleState = 'checking' | 'available' | 'mine' | 'follow' | 'processing' | 'requested' | 'none';

/** title page state: `TitleState` with 'partly', 'declined', 'delayed' and 'soon' split out (see header) */
export type TitlePageState = TitleState | 'partly' | 'declined' | 'delayed' | 'soon';

interface OpenInfo {
  open: boolean;
  status: string | null;
  following: boolean;
  mine: boolean;
  inLibrary: boolean;
  closed: ClosedRequest | null;
}

const NO_INFO: OpenInfo = { open: false, status: null, following: false, mine: false, inLibrary: false, closed: null };

function closedOf(c: unknown): ClosedRequest | null {
  if (!c || typeof c !== 'object') return null;
  const { status, adminNote } = c as { status?: unknown; adminNote?: unknown };
  if (status !== 'REJECTED' && status !== 'FAILED') return null;
  return { status, adminNote: typeof adminNote === 'string' && adminNote.trim() ? adminNote : null };
}

/** YYYY-MM-DD of today in the visitor's time zone */
function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export interface TitleStateResult {
  state: TitleState;
  /** state from Jellyseerr alone (used for the Request improvement button while downloading) */
  base: 'available' | 'processing' | 'requested' | 'none';
  watchHref: string;
  /**
   * Play for this title (title page, quick look, trending hero). With `handoff` on (config.playHandoff and the
   * Jellyfin item is known) it is /api/watch?item=…&back=<this page>, opened in the same tab; otherwise it
   * equals `watchHref`. Decided by lib/play-link.ts, like every other Play link.
   */
  playHref: string;
  handoff: boolean;
  /** the signed-in viewer follows this title (only meaningful in the 'follow' state) */
  following: boolean;
  setFollowing: (on: boolean) => void;
  /** run the open-request lookup again (e.g. after the server said the request is gone) */
  recheck: () => void;
  /** finer state for the title page (see header); the quick-look keeps using `state` */
  page: TitlePageState;
  /** status of the open Surflix request (PENDING_ADMIN … PROCESSING), when there is one */
  openStatus: string | null;
  /** the viewer's own newest request, when it ended REJECTED or FAILED and nothing is open */
  closed: ClosedRequest | null;
}

export function useTitleState(
  item: JellyseerrMediaItem | null,
  active = true,
): TitleStateResult {
  const config = useAppConfig();
  const viewer = useViewer();
  const status = item?.mediaInfo?.status;
  const jsBase: TitleStateResult['base'] =
    status === AVAILABLE || status === PARTIALLY_AVAILABLE
      ? 'available'
      : status === PROCESSING
        ? 'processing'
        : status === PENDING
          ? 'requested'
          : 'none';

  const [info, setInfo] = useState<OpenInfo | null>(null);
  const [jellyfinId, setJellyfinId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const id = item?.id;
  const type = item?.mediaType;
  const viewerStatus = viewer.status;

  // Not on Surflix per Jellyseerr: ask whether the library snapshot has it anyway, whether someone (or
  // this viewer) has an open request, and whether they follow it
  useEffect(() => {
    setInfo(null);
    if (!active || !id || !type || jsBase === 'available' || viewerStatus === 'loading') return;
    let cancelled = false;
    fetch(`/api/requests/open?type=${type}&id=${id}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : NO_INFO))
      .then(
        (d) =>
          !cancelled &&
          setInfo({
            open: !!d.open,
            status: typeof d.status === 'string' ? d.status : null,
            following: !!d.following,
            mine: !!d.mine,
            inLibrary: !!d.inLibrary,
            closed: closedOf(d.closed),
          }),
      )
      .catch(() => !cancelled && setInfo(NO_INFO));
    return () => {
      cancelled = true;
    };
  }, [id, type, jsBase, active, viewerStatus, tick]);

  // The snapshot wins: a title in the library is available even when Jellyseerr has no status for it
  const base: TitleStateResult['base'] = info?.inLibrary ? 'available' : jsBase;

  // Available: find the Jellyfin item for a deep link
  useEffect(() => {
    setJellyfinId(null);
    if (!active || !id || !type || base !== 'available') return;
    let cancelled = false;
    fetch(`/api/library/title?type=${type}&id=${id}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!cancelled && d?.jellyfinId) setJellyfinId(d.jellyfinId);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id, type, base, active]);

  const setFollowing = useCallback((on: boolean) => setInfo((i) => (i ? { ...i, following: on } : i)), []);
  const recheck = useCallback(() => setTick((n) => n + 1), []);

  // requested from this browser a moment ago: no need to wait for the lookup (or a reload) to say so
  const justRequested = useRequested(type, id);

  const state: TitleState =
    base === 'available'
      ? 'available'
      : justRequested
        ? 'mine'
        : info === null
        ? 'checking'
        : info.mine
          ? 'mine'
          : info.open
            ? 'follow'
            : base;


  const releaseDate = item?.releaseDate || item?.firstAirDate || null;
  const closed = state === 'none' ? (info?.closed ?? null) : null;
  const page: TitlePageState =
    state === 'available'
      ? status === PARTIALLY_AVAILABLE
        ? 'partly'
        : 'available'
      : state === 'none'
        ? closed?.status === 'REJECTED'
          ? 'declined'
          : closed?.status === 'FAILED'
            ? 'delayed'
            : releaseDate && releaseDate.slice(0, 10) > today()
              ? 'soon'
              : 'none'
        : state;

  const following = !!info?.following;

  const home = config?.jellyfinUrl || '#';
  const watchHref = jellyfinId && config?.jellyfinUrl ? watchUrl(jellyfinId, config.jellyfinUrl, config.jellyfinServerId) : home;
  // one rule for every Play link (lib/play-link.ts): handoff on -> /api/watch?item=…&back=<this page>, same tab;
  // off -> watchHref. Only true after the client-side config and library lookups, so it never runs on the server
  const playHref = titlePlayHref(jellyfinId, config, watchHref);
  const handoff = isSameTabPlay(playHref);
  return {
    state,
    base,
    watchHref,
    playHref,
    handoff,
    following,
    setFollowing: setFollowing,
    recheck,
    page,
    openStatus: state === 'mine' || state === 'follow' ? (info?.status ?? (justRequested ? 'PENDING_ADMIN' : null)) : null,
    closed,
  };
}
