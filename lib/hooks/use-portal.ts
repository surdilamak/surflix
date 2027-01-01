/**
 * usePortal — the site's link helpers (logic in lib/portal-urls.ts, kept separate so server components can use it
 * too). Every link is a same-origin path, so there is nothing to work out after mount.
 */
import { PORTAL_URLS, type PortalUrls } from '@/lib/portal-urls';

export function usePortal(): PortalUrls {
  return PORTAL_URLS;
}
