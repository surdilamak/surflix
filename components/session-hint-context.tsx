/**
 * Session hint for client components. The root layout passes in whether the request carried a viewer or SSO
 * cookie (the middleware's SIGNED_IN_COOKIES), so the server render and the first client render agree.
 */
'use client';

import { createContext, useContext } from 'react';

const SessionCtx = createContext(false);

/**
 * `session`: the request carried a viewer or SSO cookie. The float bar uses it to draw the right slot (signed-in vs
 * Sign in) from the first paint, before the viewer check answers, so nothing in the bar moves at hydration. A hint,
 * not an auth check: an expired cookie still swaps to Sign in once /api/viewer says "out".
 */
export function SessionHintProvider({ session, children }: { session: boolean; children: React.ReactNode }) {
  return <SessionCtx.Provider value={session}>{children}</SessionCtx.Provider>;
}

/** True when the request had a session cookie. */
export function useSessionHint(): boolean {
  return useContext(SessionCtx);
}
