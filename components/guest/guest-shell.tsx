/**
 * Guest shell (client): the Request Hub chrome around every guest page (and the signed-out Home from
 * app/landing/page.tsx): SiteBarV3 (with its skip link to #content), the page, SiteFooter, then the bottom tabs.
 * The area comes from the path. The tabs are mounted last, after the footer, so the page comes first in tab
 * order (QA m10).
 */
'use client';

import { usePathname } from 'next/navigation';
import { SiteFooter } from '@/components/site-footer';
import { LangProvider } from '@/components/connections/lang-provider';
import { ViewerProvider, useViewer } from '@/components/connections/viewer-provider';
import { SiteBarV3, SiteTabsV3 } from '@/components/site-bar-v3';
import type { SiteArea } from '@/components/site-links';
import { AnnouncementBannerSlot, AnnouncementModalHost, type AnnouncementData } from '@/components/announcements/announcements-host';

/**
 * The area a Hub path belongs to (the bar never sniffs the host). Paths outside the four areas
 * (/title/..., the legal pages) return undefined: the bar and tabs show Active=None.
 */
function areaOf(pathname: string): SiteArea | undefined {
  if (pathname === '/') return 'home';
  // /catalog is the public URL of the same page (a middleware rewrite to /browse)
  if (pathname === '/browse' || pathname.startsWith('/browse/') || pathname === '/catalog' || pathname.startsWith('/catalog/')) return 'browse';
  if (pathname === '/explore' || pathname.startsWith('/explore/')) return 'explore';
  if (pathname === '/me' || pathname.startsWith('/me/') || pathname === '/help') return 'me';
  return undefined;
}

/**
 * Is this the cinematic landing (landing-cinematic M2/M6)? `/` and the viewer not signed in. While the viewer check
 * is still loading the client cannot read the (httpOnly) session cookie, so it follows the server's hint:
 * app/landing/page.tsx (the middleware's `/` for cookie-less visitors) passes hint "out" and gets the float bar from
 * the first paint; the (guest) route (a session cookie is present) passes none and keeps the default bar until the
 * check says otherwise. So a signed-in visitor never sees the float flash.
 */
function useCinematicLanding(hint?: 'out'): boolean {
  const pathname = usePathname();
  const viewer = useViewer();
  const out = viewer.status === 'loading' ? hint === 'out' : viewer.status === 'out';
  return pathname === '/' && out;
}

/**
 * One mounted bar component whichever look it has: the nav pill can slide, and signing in on `/` swaps
 * float -> default without a reload.
 */
function HubBar({ hint }: { hint?: 'out' }) {
  const pathname = usePathname();
  const float = useCinematicLanding(hint);
  return <SiteBarV3 area={areaOf(pathname)} look={float ? 'float' : 'default'} />;
}

/** the bottom tabs, mounted after the content and footer so they come last in tab order (QA m10) */
function HubTabs() {
  const pathname = usePathname();
  return <SiteTabsV3 area={areaOf(pathname)} />;
}

/** The announcement banner under the bar; floating with glass over the cinematic landing's hero. */
function ShellBanner({ ann, hint }: { ann: AnnouncementData; hint?: 'out' }) {
  const hero = useCinematicLanding(hint);
  return <AnnouncementBannerSlot data={ann} hero={hero} />;
}

function ShellModal({ ann, hint }: { ann: AnnouncementData; hint?: 'out' }) {
  const hero = useCinematicLanding(hint);
  return <AnnouncementModalHost data={ann} hero={hero} />;
}

/**
 * `ann`: the active announcements from the server layout (lib/announcements-slot.ts); absent with nothing active,
 * and then nothing extra renders.
 *
 * `hint`: "out" only from app/landing/page.tsx (see useCinematicLanding). Left out everywhere else.
 */
export function GuestShell({ hint, ann, children }: { hint?: 'out'; ann?: AnnouncementData | null; children: React.ReactNode }) {
  return (
    <LangProvider>
      <ViewerProvider>
        <HubBar hint={hint} />
        {ann && <ShellBanner ann={ann} hint={hint} />}
        {/* id: the skip link's target */}
        <main id="content" className="flex-1">{children}</main>
        <SiteFooter />
        <HubTabs />
        {ann && <ShellModal ann={ann} hint={hint} />}
      </ViewerProvider>
    </LangProvider>
  );
}
