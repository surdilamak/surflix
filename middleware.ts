/**
 * Middleware: one site on surflix.my.id (since 2026-12; the split-host mode and its ONE_DOMAIN flag were removed
 * 2027-01-02). Rules, in order:
 *  - www.<apex>: 308 to the apex, all paths.
 *  - old hosts (request.*, reference.*, surdilamak.my.id, request.surdilamak.my.id): 308 to the matching apex path
 *    (lib/site-paths.ts toApex), with a one-day max-age. /api/* is never redirected (webhooks, Telegram, push, OG).
 *  - apex: old and internal paths (/referensi/*, /landing/*, /login, /browse, /requests, /trending, /library, /help,
 *    /admin/pending, /admin/history, /?open=) redirect to their public URL; /explore/{connections,order,galaxy} and
 *    /catalog are rewritten to the internal routes; `/` is the landing without a viewer/sso cookie, otherwise Home
 *    (app/(guest)/page.tsx).
 * Hosts that are not ours (localhost, IP, tests) are treated as the apex, redirecting on their own origin.
 * Streaming (streaming.surflix.my.id) is Jellyfin, not this app.
 *
 * Static assets (/_next, /api, /favicon, etc.) bypass the middleware via the matcher config.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { APEX, hostKind, toApex, toInternal } from './lib/site-paths';

/** Same name as lib/og-url.ts PUBLIC_PATH_HEADER (that file imports next/headers, so it is not imported here). */
const PUBLIC_PATH_HEADER = 'x-surflix-public-path';

/** Cookies that mean "signed in": the Home at `/` is the member Home, otherwise the landing. */
const SIGNED_IN_COOKIES = ['surflix_viewer', 'surflix_sso'];

/** surflix.my.id from any hostname. undefined on localhost / IP (dev). */
function apexOf(hostname: string): string | undefined {
  if (/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) return undefined;
  const stripped = hostname.replace(/^(reference|request|www)\./, '');
  return stripped.includes('.') ? stripped : undefined;
}

export function middleware(request: NextRequest) {
  const hostname = request.headers.get('host')?.toLowerCase().split(':')[0] ?? '';
  const { pathname, search } = request.nextUrl;
  const proto = request.headers.get('x-forwarded-proto')?.split(',')[0] ?? 'https';
  const apex = apexOf(hostname);

  // www is not a canonical host. Until 2026-10-23 NPM did this redirect, out of sight of the repo; when the apex
  // tunnel route was pointed straight at the app it disappeared and www served a second copy, so it lives here now.
  if (apex && hostname.startsWith('www.')) {
    return NextResponse.redirect(`${proto}://${apex}${pathname}${search}`, 308);
  }

  // Old hosts and old paths: one hop to the public apex URL. Permanent since 2027-01-02 (the 307 soak ended early by
  // owner decision); the one-day max-age keeps a browser from holding a redirect forever if a path mapping changes.
  const kind = hostKind(hostname);
  const old = kind === 'request' || kind === 'reference' || kind === 'legacy';
  const target = toApex(kind, pathname, search);
  if (target !== null) {
    const current = `${pathname.replace(/\/+$/, '') || '/'}${search}`;
    if (old || target !== current) {
      const base = kind === 'other' ? request.nextUrl.origin : `${proto}://${APEX}`;
      const res = NextResponse.redirect(`${base}${target}`, 308);
      res.headers.set('Cache-Control', 'public, max-age=86400');
      return res;
    }
  }
  if (old) return NextResponse.next(); // /api/*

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

export const config = {
  matcher: [
    // Run on all paths except static assets & API
    '/((?!api|_next/static|_next/image|favicon|icon-|logo-|manifest|.*\\..*).*)',
  ],
};
