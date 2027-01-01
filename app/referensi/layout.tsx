/**
 * Reference layout: the Explore pages (/explore/connections, /explore/order, /explore/galaxy; the middleware rewrites
 * them to /referensi/*). One dark theme and one family (Bricolage Grotesque; CREATIVE-DIRECTION decisions 1-2),
 * tokens remapped in ref-v2.css; the same bar, footer and tabs as the rest of the site.
 */
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { SiteFooter } from '@/components/site-footer';
import { LangProvider } from '@/components/connections/lang-provider';
import { ViewerProvider } from '@/components/connections/viewer-provider';
import { SiteBarV3, SiteTabsV3 } from '@/components/site-bar-v3';
import { APEX } from '@/lib/site-paths';
import { ogUrl } from '@/lib/og-url';
import { getAnnouncementData } from '@/lib/announcements-slot';
import { AnnouncementBannerSlot, AnnouncementModalHost } from '@/components/announcements/announcements-host';
import './referensi.css';
import './ref-v2.css';

// Fonts are vendored in the repo so the build does not need to fetch them from Google.
// Fetching at build time broke CI three times in one day. A variable font under the OFL license.
const barFont = localFont({
  src: '../../public/fonts/bricolage-var-latin.woff2',
  weight: '400 600',
  display: 'swap',
});

export async function generateMetadata(): Promise<Metadata> {
  // Previews and og:image carry the apex.
  const base = `https://${APEX}`;
  // This openGraph replaces the root one, so it carries its own og:url (PROD-QA F2)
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
  // the announcement banner / pop-up: something active only (null otherwise: no extra markup)
  const ann = await getAnnouncementData();
  return (
    <div className={`ref-root ref-v2 ${barFont.className}`} style={{ ['--sb-font' as string]: barFont.style.fontFamily }}>
      {/* Content that appears on scroll stays visible if the script fails */}
      <noscript>
        <style>{'.ref-reveal{opacity:1!important;transform:none!important}'}</style>
      </noscript>
      <LangProvider>
        <ViewerProvider>
          {/* one fragment for bar + banner: keeps the tree shape, so React's generated ids stay as they were */}
          <>
            <SiteBarV3 area="explore" />
            {ann && <AnnouncementBannerSlot data={ann} />}
          </>
          {/* the skip link's target; a flex column like .ref-root, so the pages lay out as before */}
          <div id="content" className="ref-content">
            {children}
          </div>
          <SiteFooter />
          {/* after the footer: the tabs come last in tab order on phones (QA m10) */}
          <SiteTabsV3 area="explore" />
          {ann && <AnnouncementModalHost data={ann} />}
        </ViewerProvider>
      </LangProvider>
    </div>
  );
}
