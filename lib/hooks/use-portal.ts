/**
 * usePortal — URL helper for the Reference portal <-> Request Hub (logic in lib/portal-urls.ts,
 * kept separate so server components can use it too).
 */
'use client';

import { useEffect, useState } from 'react';
import { buildPortalUrls, type PortalUrls } from '@/lib/portal-urls';
import { useOneDomain } from '@/components/one-domain-context';

export { buildPortalUrls };

export function usePortal(): PortalUrls {
  // Safe default for SSR / before mount (same on server & client to avoid a hydration mismatch)
  // ONE_DOMAIN: same-origin paths that do not depend on the host, so SSR and the client agree (T9)
  const one = useOneDomain();
  const [urls, setUrls] = useState<PortalUrls>(() => buildPortalUrls('', 'https:', one));

  useEffect(() => {
    setUrls(buildPortalUrls(window.location.hostname, window.location.protocol, one));
  }, [one]);

  return urls;
}
