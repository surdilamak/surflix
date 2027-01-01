/**
 * Guest shell (client): the Request Hub chrome around every guest page. The server layout
 * (app/(guest)/layout.tsx) reads the IA stage 2 nav flag and passes it in:
 *  - v1 (default): today's PortalBar (local + site links) + content + Footer, unchanged.
 *  - v2: the shared SiteBar (with its skip link to #content) + bottom tabs (components/site-bar.tsx),
 *    the area taken from the path, and the Footer with a Help & contact link. The tabs are mounted
 *    last, after the footer, so the page comes first in tab order (QA m10).
 */
'use client';

import { useCallback, useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { TopNav, PhoneNav } from '@/components/ui/top-nav';
import { Footer } from '@/components/ui/footer';
import { SiteFooter } from '@/components/site-footer';
import { LangProvider } from '@/components/connections/lang-provider';
import { ViewerProvider, useViewer } from '@/components/connections/viewer-provider';
import { AccountMenu } from '@/components/connections/account-menu';
import { PortalBar } from '@/components/portal-bar';
import { SiteBar, SiteTabs, type SiteArea } from '@/components/site-bar';
import { SiteBarV3 } from '@/components/site-bar-v3';
import { useOneDomain } from '@/components/one-domain-context';
import { useLandingCinema } from '@/components/landing-flag-context';
import { REQUESTED_EVENT } from '@/lib/hooks/use-requested';
import { AnnouncementBannerSlot, AnnouncementModalHost, type AnnouncementData } from '@/components/announcements/announcements-host';

/** request statuses that are still on their way (everything except the end states) */
const IN_PROGRESS = new Set(['PENDING_ADMIN', 'APPROVED', 'ON_SCHEDULE', 'PROCESSING']);

/**
 * Number of the visitor's requests still in progress, for the My requests badge. Reads the account's
 * guestId (or this browser's, signed out) and asks again on every page change and right after a request is
 * sent (REQUESTED_EVENT). Uses the count-only call `GET /api/requests/by-guest?id=…&count=open` ->
 * `{ open: number }` (no list download, no write). An unknown guest id gets the old shape
 * (`{ requests: [], guest: null }`, no `open`), which counts as 0. Only a non-OK answer falls back to the
 * plain list call, counted here.
 */
function usePendingCount(): number {
  const viewer = useViewer();
  const pathname = usePathname();
  const [count, setCount] = useState(0);
  const [tick, setTick] = useState(0);

  const bump = useCallback(() => setTick((n) => n + 1), []);
  useEffect(() => {
    window.addEventListener(REQUESTED_EVENT, bump);
    return () => window.removeEventListener(REQUESTED_EVENT, bump);
  }, [bump]);

  useEffect(() => {
    if (viewer.status === 'loading') return;
    // signed out: no count, even if this browser still holds an old guest id (QA M1)
    const guestId = viewer.status === 'in' ? viewer.guestId : null;
    if (!guestId) {
      setCount(0);
      return;
    }
    const ctrl = new AbortController();
    const base = `/api/requests/by-guest?id=${encodeURIComponent(guestId)}`;
    const opts = { cache: 'no-store' as const, signal: ctrl.signal };
    fetch(`${base}&count=open`, opts)
      .then(async (r) => {
        if (r.ok) {
          const d: { open?: unknown } = await r.json();
          return typeof d.open === 'number' ? d.open : 0;
        }
        const list = await fetch(base, opts);
        if (!list.ok) return 0;
        const d: { requests?: Array<{ status: string }> } = await list.json();
        return (d.requests ?? []).filter((x) => IN_PROGRESS.has(x.status)).length;
      })
      .then((n) => setCount(n))
      .catch(() => {});
    return () => ctrl.abort();
  }, [viewer.status, viewer.guestId, pathname, tick]);

  return count;
}

function HubBar() {
  const pendingCount = usePendingCount();
  return (
    <PortalBar
      current="hub"
      nav={<TopNav pendingCount={pendingCount} />}
      phoneNav={<PhoneNav pendingCount={pendingCount} />}
      account={<AccountMenu />}
      accountPanel={<AccountMenu inline />}
    />
  );
}

/**
 * The area a Hub path belongs to (the bar never sniffs the host). Paths outside the four areas
 * (/title/..., the legal pages) return undefined: the bar and tabs show Active=None.
 */
function areaOf(pathname: string): SiteArea | undefined {
  if (pathname === '/') return 'home';
  // /catalog is the public URL of the same page under ONE_DOMAIN (a middleware rewrite to /browse)
  if (pathname === '/browse' || pathname.startsWith('/browse/') || pathname === '/catalog' || pathname.startsWith('/catalog/')) return 'browse';
  if (pathname === '/explore' || pathname.startsWith('/explore/')) return 'explore';
  if (pathname === '/me' || pathname.startsWith('/me/') || pathname === '/help') return 'me';
  return undefined;
}

/** a title page holds its own Primary Sign in, so the bar's turns Secondary there (ruling 1) */
function signInKindOf(pathname: string): 'primary' | 'secondary' {
  return pathname.startsWith('/title/') ? 'secondary' : 'primary';
}

/**
 * Is this the cinematic landing (landing-cinematic M2/M6)? `/`, ONE_DOMAIN and the cinematic flag on, and the viewer
 * not signed in. While the viewer check is still loading the client cannot read the (httpOnly) session cookie, so
 * it follows the server's hint: app/landing/page.tsx (the middleware's `/` for cookie-less visitors) passes
 * hint "out" and gets the float bar from the first paint; the (guest) route (a session cookie is present) passes
 * none and keeps the default bar until the check says otherwise. So a signed-in visitor never sees the float flash.
 */
function useCinematicLanding(hint?: 'out'): boolean {
  const pathname = usePathname();
  const one = useOneDomain();
  const cine = useLandingCinema();
  const viewer = useViewer();
  const out = viewer.status === 'loading' ? hint === 'out' : viewer.status === 'out';
  return one && cine && pathname === '/' && out;
}

/**
 * ONE_DOMAIN renders SiteBarV3 directly (what SiteBar does there anyway), so the bar is one mounted component
 * whichever look it has: the nav pill can slide, and signing in on `/` swaps float -> default without a reload.
 */
function HubBarV2({ hint }: { hint?: 'out' }) {
  const pathname = usePathname();
  const one = useOneDomain();
  const float = useCinematicLanding(hint);
  if (!one) return <SiteBar host="hub" area={areaOf(pathname)} signIn={signInKindOf(pathname)} />;
  return <SiteBarV3 area={areaOf(pathname)} signIn={signInKindOf(pathname)} look={float ? 'float' : 'default'} />;
}

/**
 * The footer. ONE_DOMAIN: the one SiteFooter on every page, the cinematic landing included (SITEWIDE-DIRECTION §3;
 * it replaces the landing's FooterLine). Flag off: the Hub Footer as before.
 */
function ShellFooter({ v2 }: { v2: boolean }) {
  const one = useOneDomain();
  if (one) return <SiteFooter />;
  return <Footer v2={v2} />;
}

/** the bottom tabs, mounted after the content and footer so they come last in tab order (QA m10) */
function HubTabsV2() {
  const pathname = usePathname();
  return <SiteTabs host="hub" area={areaOf(pathname)} />;
}

/** The announcement banner under the bar; floating with glass over the cinematic landing's hero (ONE_DOMAIN only). */
function ShellBanner({ ann, hint }: { ann: AnnouncementData; hint?: 'out' }) {
  const hero = useCinematicLanding(hint);
  return <AnnouncementBannerSlot data={ann} hero={hero} />;
}

function ShellModal({ ann, hint }: { ann: AnnouncementData; hint?: 'out' }) {
  const hero = useCinematicLanding(hint);
  return <AnnouncementModalHost data={ann} hero={hero} />;
}

/**
 * `ann`: the active announcements from the server layout (lib/announcements-slot.ts); absent with the flag off or
 * with nothing active, and then nothing extra renders.
 *
 * `hint`: "out" only from app/landing/page.tsx with the cinematic flag on (see useCinematicLanding). Left out
 * everywhere else, so those pages render exactly as before.
 */
export function GuestShell({ v2, hint, ann, children }: { v2: boolean; hint?: 'out'; ann?: AnnouncementData | null; children: React.ReactNode }) {
  return (
    <LangProvider>
      <ViewerProvider>
        {v2 ? <HubBarV2 hint={hint} /> : <HubBar />}
        {ann && <ShellBanner ann={ann} hint={hint} />}
        {/* id: the skip link's target (v2) */}
        <main id={v2 ? 'content' : undefined} className="flex-1">{children}</main>
        <ShellFooter v2={v2} />
        {v2 && <HubTabsV2 />}
        {ann && <ShellModal ann={ann} hint={hint} />}
      </ViewerProvider>
    </LangProvider>
  );
}
