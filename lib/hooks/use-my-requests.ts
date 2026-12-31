/**
 * useMyRequests (IA stage 2): the visitor's own requests, shared by the bar badge, the Browse poster
 * markers, My Surflix and (wave 3) Home. Replaces the guest layout's usePendingCount for v2.
 *
 * Whose requests: the signed-in account's guestId only. Signed out there is no requests state: a
 * leftover `surflix_guest_info` in this browser may belong to the last person who used it (QA M1).
 *
 * One store per page, not per caller: every mounted hook reads the same snapshot, and a fetch is shared
 * while it is in flight. It refetches on REQUESTED_EVENT (a request was just sent), when the tab comes
 * back into view, and when a caller asks (`refresh`, or `refreshKey` changing, e.g. the pathname).
 *
 * API: GET /api/requests/by-guest?id=<guestId> (.planning/api/API-CONTRACT.md, IA stage 2).
 * A non-OK answer (500 since stage 2) is an error state, never "no requests".
 */
'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { watchUrl } from '@/lib/jellyfin';
import { homeWatchHref, titlePlayHref } from '@/lib/play-link';
import { REQUESTED_EVENT } from './use-requested';

export interface MyRequest {
  id: string;
  tmdbId: number | null;
  title: string;
  mediaType: 'movie' | 'tv';
  posterPath?: string | null;
  backdropPath?: string | null;
  releaseDate?: string | null;
  status: string;
  requestedAt: string;
  approvedAt?: string | null;
  availableAt?: string | null;
  rejectedAt?: string | null;
  adminNote?: string | null;
  /** Jellyfin item id, only for AVAILABLE / PARTIALLY_AVAILABLE titles in the library snapshot (else null) */
  jellyfinId?: string | null;
}

/** Still on its way: counts on the My Surflix badge (same set as the v1 badge). */
export const OPEN_STATUSES = new Set(['PENDING_ADMIN', 'APPROVED', 'ON_SCHEDULE', 'PROCESSING']);
/** Draws "your request in progress" on a poster: open, plus a partly ready series (review Q3). */
export const IN_FLIGHT_STATUSES = new Set([...OPEN_STATUSES, 'PARTIALLY_AVAILABLE']);

/** Rough share of the way, for the poster bar: requested 25 · approved 50 · downloading 75 · partly 90. */
export function progressOf(status: string): number {
  switch (status) {
    case 'PENDING_ADMIN':
      return 25;
    case 'APPROVED':
    case 'ON_SCHEDULE':
      return 50;
    case 'PROCESSING':
      return 75;
    case 'PARTIALLY_AVAILABLE':
      return 90;
    default:
      return 0;
  }
}

interface Snapshot {
  guestId: string | null;
  state: 'idle' | 'loading' | 'ready' | 'error';
  requests: MyRequest[];
}

const EMPTY: Snapshot = { guestId: null, state: 'idle', requests: [] };
let snap: Snapshot = EMPTY;
let inflight: { guestId: string; p: Promise<void> } | null = null;
const listeners = new Set<() => void>();

function set(next: Snapshot) {
  snap = next;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

function load(guestId: string | null, force = false): Promise<void> {
  if (!guestId) {
    if (snap.guestId !== null || snap.state !== 'ready') set({ guestId: null, state: 'ready', requests: [] });
    return Promise.resolve();
  }
  if (inflight && inflight.guestId === guestId && !force) return inflight.p;
  // keep the old list on screen while refreshing the same guest; a new guest starts from loading
  if (snap.guestId !== guestId) set({ guestId, state: 'loading', requests: [] });
  else if (snap.state === 'error' || snap.state === 'idle') set({ ...snap, state: 'loading' });
  const p = fetch(`/api/requests/by-guest?id=${encodeURIComponent(guestId)}`, { cache: 'no-store' })
    .then(async (r) => {
      if (!r.ok) throw new Error(String(r.status));
      const d: { requests?: MyRequest[] } = await r.json();
      if (snap.guestId === guestId) set({ guestId, state: 'ready', requests: d.requests ?? [] });
    })
    .catch(() => {
      // a failed background refresh keeps the list it already had
      if (snap.guestId === guestId) set({ guestId, state: snap.requests.length ? 'ready' : 'error', requests: snap.requests });
    })
    .finally(() => {
      if (inflight?.p === p) inflight = null;
    });
  inflight = { guestId, p };
  return p;
}

export interface MyRequestsResult {
  /** 'idle' until the viewer is known; 'ready' with an empty list when this browser has no guest id */
  state: Snapshot['state'];
  requests: MyRequest[];
  /** requests still on their way (the badge number) */
  open: number;
  guestId: string | null;
  refresh: () => Promise<void>;
  /** the visitor's own in-flight request on a title, if any (for poster markers) */
  inFlight: (mediaType: string | null | undefined, tmdbId: number | null | undefined) => MyRequest | null;
}

export function useMyRequests(refreshKey?: unknown): MyRequestsResult {
  const viewer = useViewerOptional();
  const s = useSyncExternalStore(subscribe, () => snap, () => EMPTY);
  const viewerReady = !viewer || viewer.status !== 'loading';
  const accountId = viewer?.status === 'in' ? viewer.guestId : null;

  const resolveId = useCallback(() => accountId, [accountId]);

  useEffect(() => {
    if (!viewerReady) return;
    load(resolveId());
  }, [viewerReady, resolveId, refreshKey]);

  useEffect(() => {
    if (!viewerReady) return;
    const again = () => load(resolveId(), true);
    const onVisible = () => document.visibilityState === 'visible' && again();
    window.addEventListener(REQUESTED_EVENT, again);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener(REQUESTED_EVENT, again);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [viewerReady, resolveId]);

  const refresh = useCallback(() => load(resolveId(), true), [resolveId]);
  const inFlight = useCallback(
    (mt: string | null | undefined, id: number | null | undefined) => {
      if (!mt || !id) return null;
      return s.requests.find((r) => r.tmdbId === id && r.mediaType === mt && IN_FLIGHT_STATUSES.has(r.status)) ?? null;
    },
    [s.requests]
  );

  return {
    state: viewerReady ? s.state : 'idle',
    requests: s.requests,
    open: s.requests.filter((r) => OPEN_STATUSES.has(r.status)).length,
    guestId: s.guestId,
    refresh,
    inFlight,
  };
}

/**
 * Where Watch ↗ goes for one title: its Jellyfin details page when the id is known, else the Jellyfin
 * home (the by-guest `jellyfinId` can be null until the library snapshot has the title).
 * With the handoff on (lib/play-link.ts) the title link is /api/watch?item=…&back=<this page> (render it in the
 * same tab: `isSameTabPlay`) and the home link is /api/watch?to=home (still a new tab).
 */
export function watchHrefFor(
  jellyfinId: string | null | undefined,
  config: { jellyfinUrl?: string; jellyfinServerId?: string; playHandoff?: boolean } | null | undefined
): string {
  const base = config?.jellyfinUrl || 'https://streaming.surflix.my.id';
  return jellyfinId
    ? titlePlayHref(jellyfinId, config, watchUrl(jellyfinId, base, config?.jellyfinServerId))
    : homeWatchHref(config, base);
}
