/**
 * usePushStatus (IA stage 2): this browser's Web Push state, shared by every caller on the page
 * (My Surflix settings, the request cards' "Notify me on this device", the notify prompt after a request).
 * Nothing here prompts by itself: `enable` must run from a click (lib/push-client.ts).
 */
'use client';

import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { getPushStatus, subscribePush, unsubscribePush, type PushStatus } from '@/lib/push-client';

export type PushState = PushStatus | 'loading';

let current: PushState = 'loading';
let started = false;
const listeners = new Set<() => void>();
const set = (s: PushState) => {
  current = s;
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** iPhone/iPad Safari outside a home-screen install: Web Push is not offered there (S2-08). */
export function iosWithoutInstall(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent;
  const ios = /iPad|iPhone|iPod/.test(ua) || (ua.includes('Macintosh') && navigator.maxTouchPoints > 1);
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    (typeof window !== 'undefined' && window.matchMedia?.('(display-mode: standalone)').matches);
  return ios && !standalone;
}

export function usePushStatus() {
  const status = useSyncExternalStore(subscribe, () => current, () => 'loading' as PushState);

  useEffect(() => {
    if (started) return;
    started = true;
    getPushStatus().then(set);
  }, []);

  /** call from a click: asks for permission and subscribes this browser for the guest */
  const enable = useCallback(async (guestId: string) => {
    const s = await subscribePush(guestId);
    set(s);
    return s;
  }, []);

  const disable = useCallback(async () => {
    set('loading');
    await unsubscribePush();
    set('granted-no-push');
  }, []);

  return { status, enable, disable };
}
