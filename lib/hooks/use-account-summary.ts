/**
 * useAccountSummary (IA v3): `{ open, ready, unseenReady }` for the signed-in viewer, from
 * GET /api/me/summary (.planning/api/API-CONTRACT.md, one-domain wave 2). Feeds the account menu line
 * "{n} open · {r} ready" and the unseen-Ready dot on the avatar and the Account tab (IA-V3 §10.6).
 *
 * One store per page (the bar and the tabs share one fetch). Refetches when the path changes, when a
 * request is sent (REQUESTED_EVENT), when the tab comes back into view, and after markReadySeen().
 * Signed out, or any error: all zero, so no dot and no count (never a wrong count).
 */
'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { useViewerOptional } from '@/components/connections/viewer-provider';
import { REQUESTED_EVENT } from './use-requested';

export interface AccountSummary {
  open: number;
  ready: number;
  unseenReady: number;
}

const ZERO: AccountSummary = { open: 0, ready: 0, unseenReady: 0 };
const SEEN_EVENT = 'surflix:ready-seen';
let snap: AccountSummary = ZERO;
let inflight: Promise<void> | null = null;
let lastAt = 0;
const listeners = new Set<() => void>();

function set(next: AccountSummary) {
  if (next.open === snap.open && next.ready === snap.ready && next.unseenReady === snap.unseenReady) return;
  snap = next;
  listeners.forEach((l) => l());
}

function num(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

function load(force = false): Promise<void> {
  if (inflight) return inflight;
  if (!force && Date.now() - lastAt < 1500) return Promise.resolve();
  inflight = fetch('/api/me/summary', { cache: 'no-store' })
    .then(async (r) => {
      if (!r.ok) return set(ZERO);
      const d: Partial<AccountSummary> = await r.json();
      set({ open: num(d.open), ready: num(d.ready), unseenReady: num(d.unseenReady) });
    })
    .catch(() => {})
    .finally(() => {
      lastAt = Date.now();
      inflight = null;
    });
  return inflight;
}

/**
 * Tell the server that ready requests were seen (`all`: /me/requests was opened; or one title was
 * opened or played after it became ready). Clears the dot. Fire and forget; signed out it is a 401.
 */
export function markReadySeen(body: { all: true } | { tmdbId: number; mediaType: 'movie' | 'tv' }) {
  if (!snap.unseenReady) return; // nothing to clear: no write
  fetch('/api/me/ready-seen', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
    .then(async (r) => {
      if (!r.ok) return;
      const d: Partial<AccountSummary> = await r.json();
      set({ open: num(d.open), ready: num(d.ready), unseenReady: num(d.unseenReady) });
      window.dispatchEvent(new Event(SEEN_EVENT));
    })
    .catch(() => {});
}

export function useAccountSummary(refreshKey?: unknown): AccountSummary {
  const viewer = useViewerOptional();
  const signedIn = viewer?.status === 'in';
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => snap,
    () => ZERO
  );

  useEffect(() => {
    if (!signedIn) {
      set(ZERO);
      return;
    }
    load();
  }, [signedIn, refreshKey]);

  useEffect(() => {
    if (!signedIn) return;
    const again = () => load(true);
    const onVisible = () => document.visibilityState === 'visible' && load();
    window.addEventListener(REQUESTED_EVENT, again);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener(REQUESTED_EVENT, again);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [signedIn]);

  return signedIn ? value : ZERO;
}
