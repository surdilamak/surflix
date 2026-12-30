/**
 * One-domain path map (IA-V3 §1 and §5, ONE-DOMAIN-PLAN §2.2). Pure: no `next/*` imports, edge-safe.
 *
 * Public URL -> internal route (apex rewrites, see toInternal):
 *   /explore/connections                  -> /referensi
 *   /explore/connections/{movie|tv}/{id}  -> /referensi/{movie|tv}/{id}
 *   /explore/order, /explore/order/{id}   -> /referensi/timeline, /referensi/timeline/{id}
 *   /explore/galaxy                       -> /referensi/galaxy
 *   /catalog[/*]                          -> /browse[/*]   (the page folder keeps its name)
 *
 * Old URL -> apex URL (one hop, query kept, see toApex):
 *   request.*  /requests -> /me/requests      /trending -> /catalog?sort=trending
 *              /library  -> /catalog?scope=on  /login    -> /admin/login
 *              /help     -> /me/settings#help (query kept, before the fragment)
 *              /admin/pending -> /admin/requests  /admin/history -> /admin/requests?view=history
 *              /admin (old hosts only) -> /admin/login (see toApex)
 *              /?open=(movie|tv):N -> /title/{movie|tv}/N (open dropped, other params kept, e.g. request=1)
 *              /browse -> /catalog (any host, query kept; IA-V3 §10 renames Browse to Catalog)
 *              /referensi/*                   -> by the reference.* rows
 *              /api/*                         -> NOT redirected (webhooks, Telegram, push, OG)
 *              anything else                  -> same path
 *   reference. /                -> /explore/connections   (/?saga=x -> /explore/order/x)
 *              /{movie|tv}/{id} -> /explore/connections/{movie|tv}/{id}
 *              /new             -> /catalog?scope=on&sort=new
 *              /galaxy          -> /explore/galaxy
 *              /timeline[/{id}] -> /explore/order[/{id}]   (/timeline?saga=x -> /explore/order/x)
 *              hub-only paths (/browse -> /catalog, /me, /explore, /help, ...) -> same path (requests rules apply)
 *   apex       /referensi/*, /landing[/*], /login -> the rows above, /*, /admin/login
 *   surdilamak.my.id and request.surdilamak.my.id -> the same rows, against the apex
 */

export type HostKind = 'apex' | 'request' | 'reference' | 'legacy' | 'other';

export const APEX = 'surflix.my.id';

export function hostKind(hostname: string): HostKind {
  const h = hostname.toLowerCase().split(':')[0].replace(/^www\./, '');
  if (h === APEX) return 'apex';
  if (h === 'request.surflix.my.id') return 'request';
  if (h === 'reference.surflix.my.id') return 'reference';
  if (h === 'surdilamak.my.id' || h === 'request.surdilamak.my.id') return 'legacy';
  return 'other';
}

function splitPath(p: string): { path: string; query: string } {
  const i = p.search(/[?#]/);
  const path = i === -1 ? p : p.slice(0, i);
  const rest = i === -1 ? '' : p.slice(i);
  return { path: path.replace(/\/+$/, '') || '/', query: rest.startsWith('?') ? rest.slice(1) : '' };
}

/** Merge a target's own query with the original one (target keys win). Original text is kept raw. */
function withQuery(target: string, own: string, orig: string): string {
  const ownKeys = new Set(own ? own.split('&').map((kv) => decodeURIComponent(kv.split('=')[0])) : []);
  const kept = orig
    ? orig.split('&').filter((kv) => {
        if (!kv) return false;
        try {
          return !ownKeys.has(decodeURIComponent(kv.split('=')[0]));
        } catch {
          return true;
        }
      })
    : [];
  const s = [own, ...kept].filter(Boolean).join('&');
  return s ? `${target}?${s}` : target;
}

/** Remove one key from a raw query string, keeping the rest as written. */
function dropParam(query: string, key: string): string {
  const keyOf = (kv: string) => {
    const k = kv.split('=')[0];
    try { return decodeURIComponent(k.replace(/\+/g, ' ')); } catch { return k; }
  };
  return query.split('&').filter((kv) => kv && keyOf(kv) !== key).join('&');
}

/** Reference-portal path (as seen on reference.*, e.g. `/movie/62`) -> public apex path. */
export function refPublicPath(p = ''): string {
  const { path, query } = splitPath(p || '/');
  const q = (t: string, own = '') => withQuery(t, own, query);
  if (path === '/') {
    const saga = new URLSearchParams(query).get('saga');
    if (saga) {
      return withQuery(`/explore/order/${encodeURIComponent(saga)}`, '', dropParam(query, 'saga'));
    }
    return q('/explore/connections');
  }
  if (path === '/new') return q('/catalog', 'scope=on&sort=new');
  if (path === '/galaxy') return q('/explore/galaxy');
  if (path === '/timeline' || path.startsWith('/timeline/')) {
    const rest = path.slice('/timeline'.length);
    const saga = new URLSearchParams(query).get('saga');
    if (!rest && saga) {
      return withQuery(`/explore/order/${encodeURIComponent(saga)}`, '', dropParam(query, 'saga'));
    }
    return q(`/explore/order${rest}`);
  }
  if (path.startsWith('/movie/') || path.startsWith('/tv/')) return q(`/explore/connections${path}`);
  return q(path);
}

/** Paths that exist only on the Request Hub (never on reference.*). */
const HUB_ONLY = ['/browse', '/catalog', '/me', '/explore', '/requests', '/trending', '/library', '/help', '/verify', '/admin', '/terms', '/privacy', '/title'];
const isHubOnly = (p: string) => HUB_ONLY.some((h) => p === h || p.startsWith(`${h}/`));

/** Rules for request.*, the apex and legacy hosts (everything that is not reference.*). */
function genericToApex(path: string, query: string): string | null {
  if (path === '/api' || path.startsWith('/api/')) return null;
  if (path === '/landing' || path.startsWith('/landing/')) {
    const rest = path.slice('/landing'.length) || '/';
    return withQuery(rest, '', query);
  }
  if (path === '/referensi' || path.startsWith('/referensi/')) {
    return refPublicPath(`${path.slice('/referensi'.length) || '/'}${query ? `?${query}` : ''}`);
  }
  // Title page switch (TITLE-PAGE-PLAN T7): the old deep link `/?open=movie:78` goes straight to the page, one hop.
  // `open` is dropped, every other param (`request=1`, utm, ...) is kept as written. A malformed `open` is left alone.
  if (path === '/') {
    const m = /^(movie|tv):(\d{1,9})$/.exec(new URLSearchParams(query).get('open') ?? '');
    if (m) return withQuery(`/title/${m[1]}/${Number(m[2])}`, '', dropParam(query, 'open'));
  }
  if (path === '/requests') return withQuery('/me/requests', '', query);
  if (path === '/browse' || path.startsWith('/browse/')) return withQuery(`/catalog${path.slice('/browse'.length)}`, '', query);
  if (path === '/trending') return withQuery('/catalog', 'sort=trending', query);
  if (path === '/library') return withQuery('/catalog', 'scope=on', query);
  if (path === '/login') return withQuery('/admin/login', '', query);
  // Pages that only redirect on the server: point straight at their final URL (PROD-QA F1, one hop).
  if (path === '/help') return `${withQuery('/me/settings', '', query)}#help`;
  if (path === '/admin/pending') return withQuery('/admin/requests', '', query);
  if (path === '/admin/history') return withQuery('/admin/requests', 'view=history', query);
  return withQuery(path, '', query);
}

/**
 * Where an old-host (or apex legacy) request goes on the apex: `path?query`, or null when it must
 * not be redirected (/api/*). `search` may start with `?`.
 */
export function toApex(kind: HostKind, pathname: string, search = ''): string | null {
  const { path } = splitPath(pathname);
  const query = search.replace(/^\?/, '');
  if (path === '/api' || path.startsWith('/api/')) return null;
  // Old hosts: the admin cookie is host-only, so nobody arriving here is signed in on the apex as far as
  // this host can tell. A signed-out admin ends on /admin/login anyway, and /admin/login sends a signed-in
  // one on to /admin (QA m7), so /admin/login is the one-hop target. The apex keeps /admin as is.
  if (path === '/admin' && kind !== 'apex' && kind !== 'other') return withQuery('/admin/login', '', query);
  if (kind === 'reference') {
    if (path.startsWith('/referensi')) return genericToApex(path, query);
    if (isHubOnly(path)) return genericToApex(path, query);
    return refPublicPath(`${path}${query ? `?${query}` : ''}`);
  }
  return genericToApex(path, query);
}

/** Apex public path -> internal route, or null when the path needs no rewrite. */
export function toInternal(pathname: string): string | null {
  const { path } = splitPath(pathname);
  if (path === '/explore/connections') return '/referensi';
  if (path.startsWith('/explore/connections/')) return `/referensi/${path.slice('/explore/connections/'.length)}`;
  if (path === '/explore/order') return '/referensi/timeline';
  if (path.startsWith('/explore/order/')) return `/referensi/timeline/${path.slice('/explore/order/'.length)}`;
  if (path === '/explore/galaxy') return '/referensi/galaxy';
  if (path === '/catalog' || path.startsWith('/catalog/')) return `/browse${path.slice('/catalog'.length)}`;
  return null;
}

/** Links that servers put into Telegram, email and push payloads. Flag off = today's value. */
export function requestsLink(oneDomain: boolean): string {
  return oneDomain ? '/me/requests' : '/requests';
}
export function adminRequestsLink(oneDomain: boolean): string {
  return oneDomain ? '/admin/requests' : '/admin/pending';
}
