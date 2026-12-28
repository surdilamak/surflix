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
 * The open-request lookup (GET /api/requests/open) runs again when the viewer signs in or out,
 * because `following` and `mine` depend on who is looking.
 * The server blocks the same duplicates (POST /api/request), this only keeps people from trying.
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAppConfig } from './use-app-config';
import { watchUrl } from '@/lib/jellyfin';
import { useViewer } from '@/components/connections/viewer-provider';
import { useRequested } from './use-requested';
import type { JellyseerrMediaItem } from '@/lib/jellyseerr';

// Jellyseerr media status (see JELLYSEERR_STATUS in lib/jellyseerr.ts; not imported so the server
// client does not end up in the browser bundle)
const PENDING = 2;
const PROCESSING = 3;
const PARTIALLY_AVAILABLE = 4;
const AVAILABLE = 5;

export type TitleState = 'checking' | 'available' | 'mine' | 'follow' | 'processing' | 'requested' | 'none';

interface OpenInfo {
  open: boolean;
  following: boolean;
  mine: boolean;
  inLibrary: boolean;
}

const NO_INFO: OpenInfo = { open: false, following: false, mine: false, inLibrary: false };

export interface TitleStateResult {
  state: TitleState;
  /** state from Jellyseerr alone (used for the Request improvement button while downloading) */
  base: 'available' | 'processing' | 'requested' | 'none';
  watchHref: string;
  /** the signed-in viewer follows this title (only meaningful in the 'follow' state) */
  following: boolean;
  setFollowing: (on: boolean) => void;
  /** run the open-request lookup again (e.g. after the server said the request is gone) */
  recheck: () => void;
}

export function useTitleState(item: JellyseerrMediaItem | null, active = true): TitleStateResult {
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
          setInfo({ open: !!d.open, following: !!d.following, mine: !!d.mine, inLibrary: !!d.inLibrary }),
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
  const home = config?.jellyfinUrl || '#';
  const watchHref = jellyfinId && config?.jellyfinUrl ? watchUrl(jellyfinId, config.jellyfinUrl, config.jellyfinServerId) : home;
  return { state, base, watchHref, following: !!info?.following, setFollowing, recheck };
}
