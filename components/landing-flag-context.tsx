/**
 * Cinematic-landing flag for client components. The root layout reads `landingCinema()` (and ONE_DOMAIN) on the
 * server and passes the result in, so the server render and the first client render agree. True = signed-out Home
 * shows the cinematic landing. Next to OneDomainProvider (components/one-domain-context.tsx).
 */
'use client';

import { createContext, useContext } from 'react';

const Ctx = createContext(false);

export function LandingFlagProvider({ value, children }: { value: boolean; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** True when the cinematic landing is on (flag on and ONE_DOMAIN on). */
export function useLandingCinema(): boolean {
  return useContext(Ctx);
}
