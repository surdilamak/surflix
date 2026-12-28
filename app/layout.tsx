import type { Metadata, Viewport } from 'next';
import './globals.css';

const SITE_URL = 'https://surflix.my.id';
const SITE_TITLE = 'Surflix · Personal Media Hub';
const SITE_DESCRIPTION =
  "Your personal media butler. Request a movie, sit back, and we'll have it ready before the popcorn even cools.";

export const metadata: Metadata = {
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
    images: [
      {
        url: '/logo-wordmark.png',
        width: 1354,
        height: 372,
        alt: 'Surflix · Request Hub',
      },
    ],
    locale: 'en_US',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ['/logo-wordmark.png'],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'Surflix',
  },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  // no maximumScale: pinch-zoom must stay available (WCAG 1.4.4). iOS input auto-zoom is avoided by
  // giving form fields 16px text on phones instead (request.css, referensi.css, admin.css).
  viewportFit: 'cover', // so env(safe-area-inset-*) works (iPhone notch, PWA mode)
  themeColor: '#0d0d0f',
  colorScheme: 'dark',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-rq-bg text-white antialiased">
        {children}
      </body>
    </html>
  );
}
