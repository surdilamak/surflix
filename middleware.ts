/**
 * Middleware — hostname-based routing
 *
 * Landing page hostname (rewrites `/` → `/landing`):
 * - surflix.my.id (apex — the only canonical host for the landing)
 *
 * www.surflix.my.id: redirected with 308 to the apex, all paths.
 *
 * Reference portal hostnames (rewrites everything → `/referensi/*`):
 * - reference.surflix.my.id (film reference map portal, separate from the Request Hub)
 *
 * Apex other than '/': redirected with 308 to the host that owns it (see the reason below).
 * /landing/* and (on request.*) /referensi/*: redirected to the host that owns them (UX-26);
 * exception: /referensi/galaxy (any query) stays on request.* for the admin preview.
 * Legal (/terms, /privacy): live only on the apex; subdomains are redirected there.
 *
 * Pass-through hostnames (render Request Hub or other routes normally):
 * - request.surflix.my.id (Request Hub UI)
 *
 * Streaming: streaming.surflix.my.id → Jellyfin (not this app, handled by NPM)
 *
 * Legacy domains (also rewritten to landing for transition):
 * - surdilamak.my.id, www.surdilamak.my.id
 *
 * ONE_DOMAIN (env, or the per-browser cookie surflix_host=one|split): everything lives on surflix.my.id.
 * See oneDomain() below. Flag off = the rules above, untouched.
 *
 * Static assets (/_next, /api, /favicon, etc.) — bypass via matcher config.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { APEX, hostKind, toApex, toInternal } from './lib/site-paths';
import { HOST_COOKIE, oneDomainFrom } from './lib/one-domain';

/** Same name as lib/og-url.ts PUBLIC_PATH_HEADER (that file imports next/headers, so it is not imported here). */
const PUBLIC_PATH_HEADER = 'x-surflix-public-path';

/** Cookies that mean "signed in": the Home at `/` is the member Home, otherwise the landing (one-domain only). */
const SIGNED_IN_COOKIES = ['surflix_viewer', 'surflix_sso'];

/**
 * Canonical host. `www.*` is deliberately NOT here: it is redirected to the apex first
 * (see the first rule in the middleware), so only one host claims to be the apex.
 */
const APEX_HOSTNAMES = new Set([
  'surflix.my.id',
  // Legacy support — if anyone still hits these via DNS redirect
  'surdilamak.my.id',
]);

const REFERENCE_HOSTNAMES = new Set(['reference.surflix.my.id']);

/**
 * IA stage 2: paths owned by the Request Hub. The shared bar's first paint can carry relative links on
 * reference.* (usePortal() resolves after mount), which the rewrite below would turn into
 * /referensi/<path> 404s. These paths never existed on reference.*, so they go to request.* (308).
 */
const HUB_ONLY = ['/browse', '/me', '/explore', '/requests', '/trending', '/library', '/help', '/title'];
const isHubOnly = (p: string) => HUB_ONLY.some((h) => p === h || p.startsWith(`${h}/`));

/** Legal pages are owned by the apex: one copy for all three sites. */
const LEGAL_PATHS = new Set(['/terms', '/privacy']);

/** surflix.my.id from any hostname. undefined on localhost / IP (dev). */
function apexOf(hostname: string): string | undefined {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) return undefined;
  const stripped = hostname.replace(/^(reference|request|www)\./, '');
  return stripped.includes('.') ? stripped : undefined;
}


/**
 * One-domain branch (plan ONE-DOMAIN-PLAN T6, IA-V3 §1/§5/§10). Only runs when the flag is on.
 *  - old hosts (request.*, reference.*, surdilamak, request.surdilamak): lib/site-paths toApex(), 308 with a
 *    one-day max-age (permanent since 2027-01-02; the 307 soak ended early by owner decision; the day cap keeps a
 *    browser from holding a redirect forever if a path mapping changes). /api/* is never redirected.
 *  - apex: /referensi/*, /landing/*, /login, /browse, /requests, /trending, /library redirect to their public URL;
 *    /explore/{connections,order,galaxy} and /catalog are rewritten to the internal routes;
 *    `/` is the landing without a viewer/sso cookie, otherwise Home (app/(guest)/page.tsx).
 *  - no guest bridge (IA-V3 §10): signed-out requests no longer exist.
 * Hosts that are not ours (localhost, IP, tests) are treated as the apex, redirecting on their own origin.
 */
function oneDomainResponse(request: NextRequest, hostname: string, proto: string): NextResponse | null {
  const { pathname, search } = request.nextUrl;
  const kind = hostKind(hostname);
  const target = toApex(kind, pathname, search);
  if (target !== null) {
    const current = `${pathname.replace(/\/+$/, '') || '/'}${search}`;
    const old = kind === 'request' || kind === 'reference' || kind === 'legacy';
    if (old || target !== current) {
      const base = kind === 'other' ? request.nextUrl.origin : `${proto}://${APEX}`;
      const res = NextResponse.redirect(`${base}${target}`, 308);
      res.headers.set('Cache-Control', 'public, max-age=86400');
      return res;
    }
  }
  if (kind === 'request' || kind === 'reference' || kind === 'legacy') return NextResponse.next(); // /api/*
  // The public path, before any rewrite, for og:url (lib/og-url.ts). Always overwritten, never trusted from the client.
  const headers = new Headers(request.headers);
  headers.set(PUBLIC_PATH_HEADER, pathname);
  const inner = toInternal(pathname);
  if (inner) {
    const url = request.nextUrl.clone();
    url.pathname = inner;
    return NextResponse.rewrite(url, { request: { headers } });
  }
  if (pathname === '/') {
    const signedIn = SIGNED_IN_COOKIES.some((c) => request.cookies.has(c));
    if (!signedIn) {
      const url = request.nextUrl.clone();
      url.pathname = '/landing';
      return NextResponse.rewrite(url, { request: { headers } });
    }
  }
  return NextResponse.next({ request: { headers } });
}

export function middleware(request: NextRequest) {
  const hostname = request.headers.get('host')?.toLowerCase().split(':')[0] ?? '';
  const { pathname } = request.nextUrl;
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0] ?? 'https';
  const apex = apexOf(hostname);

  // www is not a canonical host — the apex is the canonical one, on par with request.*,
  // reference.*, and streaming.*, none of which use www.
  //
  // Until 2026-10-23 this redirect was done by NPM, and nobody
  // could see it from the repo. As soon as the apex tunnel route was pointed directly at
  // the app (no longer through NPM), that redirect disappeared and
  // www.surflix.my.id started serving a second copy of the landing. The rule moved to
  // here so it lives in code and is read together with the other host rules.
  if (apex && hostname.startsWith('www.')) {
    return NextResponse.redirect(`${proto}://${apex}${pathname}${request.nextUrl.search}`, 308);
  }

  // ONE_DOMAIN on: the branch above owns every other rule. Off: everything below is unchanged.
  if (oneDomainFrom(request.cookies.get(HOST_COOKIE)?.value)) {
    const res = oneDomainResponse(request, hostname, proto);
    if (res) return res;
  }

  // UX-26: server-rendered links are built before the browser host is known, so they can come out as
  // /landing/<page> or /referensi/<page> and 404 or land on the wrong host until hydration fixes them.
  // Send them to the host that owns the page instead of relying on the client.
  //   /landing/<rest>   -> apex /<rest> (the landing is only the apex home; /landing itself is internal)
  //   /referensi/<rest> on the Request Hub -> reference.<apex>/<rest>
  if (pathname === '/landing' || pathname.startsWith('/landing/')) {
    const rest = pathname.slice('/landing'.length) || '/';
    if (apex) return NextResponse.redirect(`${proto}://${apex}${rest}${request.nextUrl.search}`, 308);
    if (rest !== '/') {
      const url = request.nextUrl.clone();
      url.pathname = rest;
      return NextResponse.redirect(url, 308);
    }
  }
  if (
    apex &&
    hostname.startsWith('request.') &&
    (pathname === '/referensi' || pathname.startsWith('/referensi/')) &&
    // The admin Galaxy preview only works on this host (admin cookie), and the admin button has no query,
    // so the whole /referensi/galaxy path (any query) stays here.
    pathname !== '/referensi/galaxy'
  ) {
    const rest = pathname.slice('/referensi'.length) || '/';
    return NextResponse.redirect(`${proto}://reference.${apex}${rest}${request.nextUrl.search}`, 308);
  }

  // Legal pages live only on the apex. From any subdomain, send them there —
  // so /terms and /privacy have one URL, not three.
  if (apex && LEGAL_PATHS.has(pathname) && !APEX_HOSTNAMES.has(hostname)) {
    return NextResponse.redirect(`${proto}://${apex}${pathname}`, 308);
  }

  // Hub-only paths that reach reference.* belong on request.* (plan §4 row 6; no flag needed).
  if (apex && REFERENCE_HOSTNAMES.has(hostname) && isHubOnly(pathname)) {
    return NextResponse.redirect(`${proto}://request.${apex}${pathname}${request.nextUrl.search}`, 308);
  }

  // Reference portal: all paths (except /api & assets, see matcher) go to /referensi/*
  if (REFERENCE_HOSTNAMES.has(hostname) && !pathname.startsWith('/referensi')) {
    const url = request.nextUrl.clone();
    url.pathname = `/referensi${pathname === '/' ? '' : pathname}`;
    return NextResponse.rewrite(url);
  }

  if (APEX_HOSTNAMES.has(hostname)) {
    // The apex home = landing.
    if (pathname === '/') {
      const url = request.nextUrl.clone();
      url.pathname = '/landing';
      return NextResponse.rewrite(url);
    }

    // The rest: send to the host that owns the page.
    //
    // Until 2026-10-23 paths other than '/' passed through as-is on the apex, so EVERY page
    // had a second URL with identical content and no canonical — surflix.my.id/browse
    // was exactly the same as request.surflix.my.id/browse, and surflix.my.id/admin
    // opened the admin login screen on the wrong host. A 308 redirect closes both
    // at once: one URL per page, and admin in only one place.
    //
    // A redirect was chosen, not a canonical tag: canonical only gives a hint to search
    // engines, both URLs stay alive and admin stays reachable.
    if (apex && !LEGAL_PATHS.has(pathname)) {
      const target = pathname.startsWith('/referensi')
        ? `${proto}://reference.${apex}${pathname.slice('/referensi'.length) || '/'}`
        : `${proto}://request.${apex}${pathname}`;
      return NextResponse.redirect(`${target}${request.nextUrl.search}`, 308);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Run on all paths except static assets & API
    '/((?!api|_next/static|_next/image|favicon|icon-|logo-|manifest|.*\\..*).*)',
  ],
};
