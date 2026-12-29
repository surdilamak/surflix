/**
 * ONE_DOMAIN flag for client components (ONE-DOMAIN-PLAN T9). The root layout reads `oneDomain()` on the
 * server and passes it in, so the server render and the first client render agree (no first-paint glitch,
 * UX-26). With the flag on, every Surflix link is a same-origin path (lib/portal-urls.ts) and the IA v3
 * chrome (bar, account menu, Home, quick-look) is used.
 */
'use client';

import { createContext, useContext } from 'react';

const Ctx = createContext(false);

export function OneDomainProvider({ value, children }: { value: boolean; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

/** True when the site is served from one domain (IA v3). */
export function useOneDomain(): boolean {
  return useContext(Ctx);
}
