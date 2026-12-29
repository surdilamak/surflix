/**
 * Wraps the landing page so poster links can ask for a sign-in: anonymous visitors do not
 * get a direct link into the library (see components/connections/watch-link.tsx).
 */
'use client';

import { LangProvider } from '@/components/connections/lang-provider';
import { ViewerProvider } from '@/components/connections/viewer-provider';
import { AccountMenu } from '@/components/connections/account-menu';
import { PortalBar } from '@/components/portal-bar';
import { SiteBar, SiteTabs } from '@/components/site-bar';
import { useRouter } from 'next/navigation';
import { WatchLink } from '@/components/connections/watch-link';

export function LandingViewer({ children }: { children: React.ReactNode }) {
  return (
    <LangProvider>
      <ViewerProvider>{children}</ViewerProvider>
    </LangProvider>
  );
}

export { WatchLink as LandingWatch };

/** IA stage 2: the bottom tabs, rendered last on the page so they come after the content in tab order (QA m10). */
export function LandingTabs() {
  // round 2 QA m2: the landing is the signed-out Home, so Home is the active area (frame 73:3481)
  return <SiteTabs host="landing" area="home" />;
}

/**
 * The same top bar as Reference and Request Hub (logo, site pill, language, account), so the three
 * sites read as one. v1: no site is active here. v2: Home is the active area. The landing text is rendered on the server, so a
 * language pick re-renders the page after the choice is stored.
 */
export function LandingBar({ v2 = false }: { v2?: boolean }) {
  const router = useRouter();
  const refresh = () => {
    // ?lang= in the URL overrides the cookie; drop it so the new choice takes effect
    const url = new URL(window.location.href);
    if (url.searchParams.has('lang')) {
      url.searchParams.delete('lang');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
    router.refresh();
  };
  // IA stage 2: the shared bar with no area active (the server reads the flag, see page.tsx)
  // the skip link jumps to the hero (#top)
  // quietAccess: the bar's Get access stays Secondary while the hero door or the bottom Get access
  // band is on screen (round 2 QA M1). Home is the active area here (round 2 QA m2).
  if (v2) return <SiteBar host="landing" area="home" onLangChange={refresh} skipTo="top" quietAccess={['lp2-door', 'lp2-band']} />;
  return <PortalBar onLangChange={refresh} account={<AccountMenu />} accountPanel={<AccountMenu inline />} />;
}
