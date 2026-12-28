/**
 * Titles this browser has just requested, so every Hub surface (poster badge, detail modal, trending
 * hero) switches to "You requested this" right after the request form succeeds, without a reload.
 *
 * It is a small in-memory store (it survives client-side navigation inside the Hub, not a reload). After a
 * reload the server is the source of truth again: GET /api/requests/open answers `mine` for the same title.
 * markRequested also fires the `surflix:requested` window event, which the Hub bar listens to so the
 * My requests count goes up at once.
 */
'use client';

import { useSyncExternalStore } from 'react';

const requested = new Set<string>();
const listeners = new Set<() => void>();

export const REQUESTED_EVENT = 'surflix:requested';

const keyOf = (mediaType: string | undefined, id: number | undefined) => `${mediaType}:${id}`;

export function markRequested(mediaType: string | undefined, id: number | undefined) {
  if (!mediaType || !id) return;
  requested.add(keyOf(mediaType, id));
  listeners.forEach((l) => l());
  window.dispatchEvent(new Event(REQUESTED_EVENT));
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** true once this browser has requested the title in this session */
export function useRequested(mediaType: string | undefined, id: number | undefined): boolean {
  const key = keyOf(mediaType, id);
  return useSyncExternalStore(
    subscribe,
    () => requested.has(key),
    () => false,
  );
}
