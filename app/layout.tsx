import type { Metadata, Viewport } from 'next';
import './globals.css';
import { landingCinema, oneDomain } from '@/lib/nav-flag';
import { cookies, headers } from 'next/headers';
import { defaultLang, getServerLang } from '@/lib/lang-server';
import { OneDomainProvider } from '@/components/one-domain-context';
import { LandingFlagProvider } from '@/components/landing-flag-context';
import { ogUrl, PUBLIC_PATH_HEADER } from '@/lib/og-url';
import { translate } from '@/lib/i18n';

const SITE_URL = 'https://surflix.my.id';
const SITE_TITLE = 'Surflix · Personal Media Hub';
const SITE_DESCRIPTION =
  "Your personal media butler. Request a movie, sit back, and we'll have it ready before the popcorn even cools.";

const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  // Private site: not for search engines (the X-Robots-Tag header in next.config.js covers non-HTML too)
  robots: { index: false, follow: false, nocache: true },
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  manifest: '/manifest.json',
  icons: {
    icon: [
      { url: '/favicon-32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-16.png', sizes: '16x16', type: 'image/png' },
    ],
    apple: '/icon-192.png',
  },
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: SITE_URL,
    siteName: 'Surflix',
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Surflix',
  },
};

/** ONE_DOMAIN: og:url is the page's own apex URL (PROD-QA F2), not Home's. Flag off: unchanged. */
/**
 * Link previews (WhatsApp, Telegram, X): the dark site card from /api/og/site and the landing's title and
 * description, in the visitor's language (crawlers send no cookie, so usually EN). Before 2027-01 this was the
 * transparent wordmark PNG, which chat apps drew on white, and the old "media butler" copy.
 */
export async function generateMetadata(): Promise<Metadata> {
  const url = await ogUrl();
  const lang = await getServerLang();
  const title = translate(lang, 'lp.meta.title');
  const description = translate(lang, 'lp.meta.desc');
  const image = { url: `/api/og/site${lang === 'id' ? '?lang=id' : ''}`, width: 1200, height: 630, alt: title, type: 'image/jpeg' };
  return {
    ...metadata,
    openGraph: { ...metadata.openGraph, title, description, images: [image], locale: lang === 'id' ? 'id_ID' : 'en_US', ...(url ? { url } : {}) },
    twitter: { ...metadata.twitter, title, description, images: [image.url] },
  };
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // no maximumScale: pinch-zoom must stay available (WCAG 1.4.4). iOS input auto-zoom is avoided by
  // giving form fields 16px text on phones instead (request.css, referensi.css, admin.css).
  viewportFit: 'cover', // so env(safe-area-inset-*) works (iPhone notch, PWA mode)
  themeColor: '#0d0d0f',
  colorScheme: 'dark',
};

/** Reveal flag on <html>, plus its safety net: removed after 3.5s unless components/reveal.tsx marked itself mounted. */
const REVEAL_FALLBACK_MS = 3500;
const REVEAL_FLAG_SCRIPT =
  "(function(d){d.setAttribute('data-js-reveal','');setTimeout(function(){" +
  "if(!d.hasAttribute('data-rv-ready'))d.removeAttribute('data-js-reveal')}," +
  REVEAL_FALLBACK_MS +
  ')})(document.documentElement)';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // ONE_DOMAIN (T9): passed to client components through context, so SSR and hydration build the same links.
  // data-default-lang: the first-visit language (Accept-Language, flag on only) until the person picks one.
  const one = await oneDomain();
  const firstLang = one ? await defaultLang() : 'en';
  // Cinematic landing flag: meaningful only with ONE_DOMAIN on (it replaces SignedOut inside Home v3).
  const cine = one && (await landingCinema());
  // Float bar (flag on only): did the request carry a session cookie? Same cookie names as the middleware's `/` split.
  const jar = cine ? await cookies() : null;
  const session = !!jar && (jar.has('surflix_viewer') || jar.has('surflix_sso'));
  // QA L4: the title page renders its text on the server in the visitor's language, so the first paint's
  // <html lang> says so too. Only there: elsewhere the client's LangProvider sets `lang` after hydration, and
  // admin / legal stay English, so a cookie-based value here would be wrong for them. The public-path header
  // is set by the middleware on every apex request (flag on only) and never trusted from the client.
  const path = one ? (await headers()).get(PUBLIC_PATH_HEADER) : null;
  const lang = path?.startsWith('/title/') ? await getServerLang() : 'en';
  return (
    // suppressHydrationWarning covers the <html> element only: the inline script below sets data-js-reveal on it
    // before React hydrates (the shared reveal utility gates on that attribute; without JS content stays visible).
    // The same script drops the flag after REVEAL_FALLBACK_MS unless <Reveal /> has mounted (data-rv-ready), so
    // a blocked chunk or a hydration crash cannot keep content hidden (MOTION §7, review S4).
    <html lang={lang} className="dark" data-one-domain={one ? '' : undefined} data-default-lang={firstLang} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: REVEAL_FLAG_SCRIPT }} />
      </head>
      <body className="min-h-screen bg-rq-bg text-white antialiased">
        <OneDomainProvider value={one}>
          <LandingFlagProvider value={cine} session={session}>{children}</LandingFlagProvider>
        </OneDomainProvider>
      </body>
    </html>
  );
}
