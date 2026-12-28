/**
 * useTitleState: what can a visitor do with this title right now? One answer for every Hub surface
 * that offers an action (detail modal, trending hero), so they never disagree.
 *
 *  - 'available'  Jellyseerr status 5 or 4 -> Watch (watchHref deep-links into Jellyfin when the
 *                 library snapshot knows the item, otherwise the Jellyfin home)
 *  - 'processing' Jellyseerr status 3 -> Downloading (disabled)
 *  - 'requested'  Jellyseerr status 2, or an open Surflix request from anyone -> Already requested (disabled)
 *  - 'none'       -> Request
 *  - 'checking'   while the open-request lookup runs, so a Request button does not flash first
 *
 * The server blocks the same duplicates (POST /api/request), this only keeps people from trying.
 */
'use client';

import { useEffect, useState } from 'react';
import { useAppConfig } from './use-app-config';
import { watchUrl } from '@/lib/jellyfin';
import type { JellyseerrMediaItem } from '@/lib/jellyseerr';

// Jellyseerr media status (see JELLYSEERR_STATUS in lib/jellyseerr.ts; not imported so the server
// client does not end up in the browser bundle)
const PENDING = 2;
const PROCESSING = 3;
const PARTIALLY_AVAILABLE = 4;
const AVAILABLE = 5;

export type TitleState = 'checking' | 'available' | 'processing' | 'requested' | 'none';

export function useTitleState(item: JellyseerrMediaItem | null, active = true): { state: TitleState; watchHref: string } {
  const config = useAppConfig();
  const status = item?.mediaInfo?.status;
  const base: TitleState =
    status === AVAILABLE || status === PARTIALLY_AVAILABLE
      ? 'available'
      : status === PROCESSING
        ? 'processing'
        : status === PENDING
          ? 'requested'
          : 'none';

  const [openRequest, setOpenRequest] = useState<boolean | null>(null);
  const [jellyfinId, setJellyfinId] = useState<string | null>(null);
  const id = item?.id;
  const type = item?.mediaType;

  // Not in Jellyseerr's queue: ask Surflix whether someone already requested it
  useEffect(() => {
    setOpenRequest(null);
    if (!active || !id || !type || base !== 'none') return;
    let cancelled = false;
    fetch(`/api/requests/open?type=${type}&id=${id}`, { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : { open: false }))
      .then((d) => !cancelled && setOpenRequest(!!d.open))
      .catch(() => !cancelled && setOpenRequest(false));
    return () => {
      cancelled = true;
    };
  }, [id, type, base, active]);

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

  const state: TitleState = base !== 'none' ? base : openRequest === null ? 'checking' : openRequest ? 'requested' : 'none';
  const home = config?.jellyfinUrl || '#';
  const watchHref = jellyfinId && config?.jellyfinUrl ? watchUrl(jellyfinId, config.jellyfinUrl, config.jellyfinServerId) : home;
  return { state, watchHref };
}
