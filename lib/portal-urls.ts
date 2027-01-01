/**
 * URL helper for the one site (surflix.my.id). Pure: used by server and client code (lib/hooks/use-portal.ts).
 * Every link is a same-origin public path, whatever host the page was requested on, so the server render and the
 * client agree on the first paint. Reference paths go through refPublicPath (`/movie/62` ->
 * `/explore/connections/movie/62`); stage 1 hub paths go straight to their stage 2 homes (hubPublicPath).
 */
import { refPublicPath } from './site-paths';

export interface PortalUrls {
  /** Path inside the portal, e.g. portalPath('/movie/62') */
  portalPath: (p?: string) => string;
  /** Link to a Reference page (public /explore/... path) */
  referenceHref: (p?: string) => string;
  /** Link to a Hub page (public path) */
  hubHref: (p?: string) => string;
  /** Link to Home */
  homeHref: (p?: string) => string;
}

/**
 * Hub path -> public apex path: Browse is Catalog (IA-V3 §10.8), and the stage 1 hub paths
 * use their stage 2 homes directly (no redirect hop).
 */
export function hubPublicPath(p = ''): string {
  const path = p || '/';
  const m = /^\/(browse|trending|library|requests)(?=$|[/?#])/.exec(path);
  if (!m) return path;
  const rest = path.slice(m[0].length);
  const join = (base: string, own: string) => {
    if (!rest) return own ? `${base}?${own}` : base;
    if (rest.startsWith('?')) return `${base}?${own ? `${own}&` : ''}${rest.slice(1)}`;
    return `${base}${rest}${own ? (rest.includes('?') ? `&${own}` : `?${own}`) : ''}`;
  };
  if (m[1] === 'browse') return join('/catalog', '');
  if (m[1] === 'trending') return join('/catalog', 'sort=trending');
  if (m[1] === 'library') return join('/catalog', 'scope=on');
  return join('/me/requests', '');
}

/** The one set of site links. */
export const PORTAL_URLS: PortalUrls = {
  portalPath: (p = '') => refPublicPath(p),
  referenceHref: (p = '') => refPublicPath(p),
  hubHref: (p = '') => hubPublicPath(p),
  homeHref: (p = '') => p || '/',
};
