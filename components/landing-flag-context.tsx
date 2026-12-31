/**
 * Cinematic-landing flag for client components. The root layout reads `landingCinema()` (and ONE_DOMAIN) on the
 * server and passes the result in, so the server render and the first client render agree. True = signed-out Home
 * shows the cinematic landing. Next to OneDomainProvider (components/one-domain-context.tsx).
 */
'use client';

import { createContext, useContext } from 'react';

const Ctx = createContext(false);
const SessionCtx = createContext(false);

/**
 * `session`: the request carried a viewer or SSO cookie (the middleware's SIGNED_IN_COOKIES). Only computed with the
 * flag on; the float bar uses it to draw the right slot (signed-in vs Sign in) from the first paint, before the
 * viewer check answers, so nothing in the bar moves at hydration. A hint, not an auth check: an expired cookie
 * still swaps to Sign in once /api/viewer says "out".
 */
export function LandingFlagProvider({ value, session = false, children }: { value: boolean; session?: boolean; children: React.ReactNode }) {
  return (
    <Ctx.Provider value={value}>
      <SessionCtx.Provider value={session}>{children}</SessionCtx.Provider>
    </Ctx.Provider>
  );
}

/** True when the cinematic landing is on (flag on and ONE_DOMAIN on). */
export function useLandingCinema(): boolean {
  return useContext(Ctx);
}

/** True when the request had a session cookie (flag on only; false otherwise). */
export function useSessionHint(): boolean {
  return useContext(SessionCtx);
}
