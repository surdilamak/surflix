/**
 * Sign-in return on the title page (Uli B1, ruling 4; TITLE-PAGE-PLAN.md Q3).
 *
 * Sign-in is an in-page dialog, so the URL does not change: the signed-out block unmounts and the signed-in
 * block mounts once `viewer.status` flips to 'in'. The intent therefore cannot live in either block; it is a
 * small pending flag here (memory, plus sessionStorage for the reload path), keyed by `type:id`:
 *  - 'watch'   set by the signed-out Sign in. The signed-in block consumes it once Play exists
 *              (page state available or partly): focus moves to Play and the status line, a polite live
 *              region, reads "Signed in. Press Play to watch." No new tab is opened by itself.
 *  - 'request' set by Sign in to request. The signed-in block consumes it once the title is requestable
 *              and opens the request form (F3). `?request=1` in the URL means the same (wave 4 redirect).
 * A flag for another title, or one older than 10 minutes, is ignored.
 */
'use client';

import { useEffect, useRef, useState } from 'react';

export type SigninIntent = 'watch' | 'request';

const STORE = 'surflix_title_return';
const MAX_AGE = 10 * 60 * 1000;
let pending: { key: string; intent: SigninIntent; at: number } | null = null;

const keyOf = (type: string, id: number) => `${type}:${id}`;

/** call right before openLogin(): remember what the person wanted to do on this title */
export function armSigninReturn(type: string, id: number, intent: SigninIntent) {
  pending = { key: keyOf(type, id), intent, at: Date.now() };
  try {
    sessionStorage.setItem(STORE, JSON.stringify(pending));
  } catch {}
}

/** read and clear the flag when it is for this title and intent */
function take(type: string, id: number, intent: SigninIntent): boolean {
  let p = pending;
  if (!p) {
    try {
      p = JSON.parse(sessionStorage.getItem(STORE) || 'null');
    } catch {
      p = null;
    }
  }
  if (!p || p.key !== keyOf(type, id) || p.intent !== intent || Date.now() - p.at > MAX_AGE) return false;
  pending = null;
  try {
    sessionStorage.removeItem(STORE);
  } catch {}
  return true;
}

/**
 * Signed-in block, Play variant. `ready` = Play is rendered. Returns the ref for Play and the live line
 * (null until the return happens; the caller shows it in the status line, which is role="status").
 */
export function useWatchReturn(type: string, id: number, ready: boolean) {
  const playRef = useRef<HTMLAnchorElement>(null);
  const [live, setLive] = useState<string | null>(null);
  useEffect(() => {
    if (!ready || !take(type, id, 'watch')) return;
    playRef.current?.focus();
    // a beat after the focus move, so the button name is read first and the line is a real change
    const timer = window.setTimeout(() => setLive('hub.title.signedin.live'), 150);
    return () => window.clearTimeout(timer);
  }, [type, id, ready]);
  return { playRef, liveKey: live };
}

/**
 * Signed-in block, Request variant. `ready` = the title is requestable (none or soon). Calls `open` once,
 * for the armed flag or for `?request=1`, and removes the param with replaceState.
 */
export function useRequestReturn(type: string, id: number, ready: boolean, open: () => void) {
  const done = useRef(false);
  useEffect(() => {
    if (!ready || done.current) return;
    const url = new URL(window.location.href);
    const fromParam = url.searchParams.get('request') === '1';
    if (!take(type, id, 'request') && !fromParam) return;
    done.current = true;
    if (fromParam) {
      url.searchParams.delete('request');
      window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
    }
    open();
  }, [type, id, ready, open]);
}
