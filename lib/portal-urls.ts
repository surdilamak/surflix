/**
 * URL helper for the three Surflix sites (landing, Request Hub, Reference). Pure functions:
 * used by the server component (landing) and the client hook (use-portal).
 *
 * Production: reference.surflix.my.id (portal) and request.surflix.my.id (hub).
 * Local (localhost / IP): the portal is at /referensi, the hub at /.
 * On the reference.* host, the middleware rewrites all paths to /referensi/*, so the paths stay clean.
 */
import { refPublicPath } from './site-paths';

export interface PortalUrls {
  /** Path inside the portal, e.g. portalPath('/movie/62') */
  portalPath: (p?: string) => string;
  /** Link to the Reference portal from anywhere (absolute in production) */
  referenceHref: (p?: string) => string;
  /** Link to the Request Hub from anywhere */
  hubHref: (p?: string) => string;
  /** Link to the landing (surflix.my.id) */
  homeHref: (p?: string) => string;
}

/** Root domain from the hostname: reference.x.y / request.x.y / www.x.y / x.y -> x.y. localhost & IP -> undefined. */
function rootDomain(hostname: string): string | undefined {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) return undefined;
  const stripped = hostname.replace(/^(reference|request|www)\./, '');
  return stripped.includes('.') ? stripped : undefined;
}

/**
 * Hub path -> public apex path under ONE_DOMAIN: Browse is Catalog (IA-V3 §10.8), and the stage 1 hub paths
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

/**
 * `oneDomain` (ONE-DOMAIN-PLAN T9): every link is a same-origin public path on the apex, whatever host the
 * page is on, so the server render and the client agree on the first paint. Reference paths go through
 * refPublicPath (`/movie/62` -> `/explore/connections/movie/62`).
 */
export function buildPortalUrls(hostname: string, protocol: string, oneDomain = false): PortalUrls {
  if (oneDomain) {
    return {
      portalPath: (p = '') => refPublicPath(p),
      referenceHref: (p = '') => refPublicPath(p),
      hubHref: (p = '') => hubPublicPath(p),
      homeHref: (p = '') => p || '/',
    };
  }
  const m = hostname.match(/^(reference|request)\./);
  const root = rootDomain(hostname);
  const onReference = m?.[1] === 'reference';
  const base = onReference ? '' : '/referensi';

  return {
    portalPath: (p = '') => `${base}${p}`,
    referenceHref: (p = '') => (root ? `${protocol}//reference.${root}${p}` : `/referensi${p}`),
    hubHref: (p = '') => (root ? `${protocol}//request.${root}${p}` : p || '/'),
    homeHref: (p = '') => (root ? `${protocol}//${root}${p}` : `/landing${p}`),
  };
}
