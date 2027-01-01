/**
 * Reference Portal layout — separate from Request Hub.
 * Served at reference.surflix.my.id (middleware rewrites to /referensi/*) or /referensi locally.
 *
 * Visual direction: taste-skill "contact sheet" — Schibsted Grotesk, navy on white,
 * a dark field at the opening, one tangerine accent for the main action.
 */
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { PortalHeader } from '@/components/connections/portal-header';
import { PortalFooter } from '@/components/connections/portal-footer';
import { SiteFooter } from '@/components/site-footer';
import { LangProvider } from '@/components/connections/lang-provider';
import { AccountMenu } from '@/components/connections/account-menu';
import { ViewerProvider } from '@/components/connections/viewer-provider';
import { PortalBar } from '@/components/portal-bar';
import { SiteBar, SiteTabs } from '@/components/site-bar';
import { navV2, oneDomain } from '@/lib/nav-flag';
import { APEX } from '@/lib/site-paths';
import { ogUrl } from '@/lib/og-url';
import { getAnnouncementData } from '@/lib/announcements-slot';
import { AnnouncementBannerSlot, AnnouncementModalHost } from '@/components/announcements/announcements-host';
import './referensi.css';
import './ref-v2.css';

// Fonts are vendored in the repo so the build does not need to fetch them from Google.
// Fetching at build time broke CI three times in one day.
// Both are variable fonts under the OFL license; one file covers the whole weight range.
const font = localFont({
  src: '../../public/fonts/schibsted-var-latin.woff2',
  weight: '400 800',
  display: 'swap',
});
// IA stage 2: the bar on every host, and (round 2) the whole Reference body under v2: one family,
// Bricolage Grotesque; Schibsted Grotesk stays for v1 only (CREATIVE-DIRECTION, decision 2).
const barFont = localFont({
  src: '../../public/fonts/bricolage-var-latin.woff2',
  weight: '400 600',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  // One-domain: previews and og:image carry the apex; otherwise today's reference host.
  const base = (await oneDomain()) ? `https://${APEX}` : process.env.NEXT_PUBLIC_REFERENCE_URL || 'https://reference.surflix.my.id';
  // This openGraph replaces the root one, so it carries its own og:url (PROD-QA F2; flag off: none, as before)
  const url = await ogUrl();
  return { ...baseMetadata, metadataBase: new URL(base), ...(url ? { openGraph: { ...baseMetadata.openGraph, url } } : {}) };
}

const baseMetadata: Metadata = {
  // metadataBase (absolute URL for og:image / canonical) is added by generateMetadata above
  title: 'Surflix Reference: every film leaves a trail',
  description: 'A map of how the films and series on Surflix connect: homages, borrowed looks, shared directors and shared universes.',
  openGraph: {
    title: 'Surflix Reference: every film leaves a trail',
    description: 'A map of how the films and series on Surflix connect.',
    siteName: 'Surflix Reference',
    type: 'website',
    images: [{ url: '/api/og/default', width: 1200, height: 630, alt: 'Surflix Reference' }],
  },
  twitter: { card: 'summary_large_image', images: ['/api/og/default'] },
};

export default async function ReferensiLayout({ children }: { children: React.ReactNode }) {
  // Reading the flag (a cookie) makes the Reference pages dynamic; most already were (plan §11).
  const v2 = await navV2();
  // ONE_DOMAIN: the site's one footer (SITEWIDE-DIRECTION §3; none on Galaxy); flag off: PortalFooter as before
  const one = await oneDomain();
  // the announcement banner / pop-up: ONE_DOMAIN and something active only (null otherwise: markup unchanged)
  const ann = await getAnnouncementData();
  return (
    // v2: one dark theme and one family (CREATIVE-DIRECTION decisions 1-2); tokens remapped in ref-v2.css
    <div
      className={v2 ? `ref-root ref-v2 ${barFont.className}` : `ref-root ${font.className}`}
      style={v2 ? { ['--sb-font' as string]: barFont.style.fontFamily } : undefined}
    >
      {/* Content that appears on scroll stays visible if the script fails */}
      <noscript>
        <style>{'.ref-reveal{opacity:1!important;transform:none!important}'}</style>
      </noscript>
      <LangProvider>
        <ViewerProvider>
          {v2 ? (
            <>
              <SiteBar host="reference" area="explore" />
              {ann && <AnnouncementBannerSlot data={ann} />}
            </>
          ) : (
            <PortalBar current="reference" nav={<PortalHeader />} account={<AccountMenu />} accountPanel={<AccountMenu inline />} />
          )}
          {/* v2: the skip link's target; a flex column like .ref-root, so the pages lay out as before */}
          {v2 ? (
            <div id="content" className="ref-content">
              {children}
            </div>
          ) : (
            children
          )}
          {one ? <SiteFooter /> : <PortalFooter v2={v2} />}
          {/* after the footer: the tabs come last in tab order on phones (QA m10) */}
          {v2 && <SiteTabs host="reference" area="explore" />}
          {ann && <AnnouncementModalHost data={ann} />}
        </ViewerProvider>
      </LangProvider>
    </div>
  );
}
