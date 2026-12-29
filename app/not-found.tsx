/**
 * Branded 404. Until 2026-10-23 there was no not-found.tsx at all, so every
 * typo fell through to Next's default screen — black text on white, with no
 * way out, on a site that is entirely dark.
 *
 * Uses the landing's visual language (lp-*) because it serves all three hosts: even on
 * reference.*, an unknown path ends up here.
 *
 * The four destinations are laid out as a 2x2 grid, not a bulleted list: a left-aligned
 * list in a narrow column leaves a gaping right margin (finding `off-centre`),
 * and a page this short leaves half the screen empty unless its content is
 * vertically centered (`hero-void`).
 */
import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './landing/landing.css';
import './(legal)/legal.css';
import { oneDomain } from '@/lib/nav-flag';
import { APEX } from '@/lib/site-paths';

const font = localFont({
  src: '../public/fonts/bricolage-var-latin.woff2',
  weight: '400 600',
  display: 'swap',
});

export const metadata: Metadata = { title: 'Not found · Surflix' };

// Flag off: today's three sites (hosts built from APEX, so the T10 grep for hard-coded hosts stays clean)
const PLACES = [
  { href: `https://${APEX}`, name: 'Surflix', what: 'the three sites, in one place' },
  { href: `https://request.${APEX}`, name: 'Request Hub', what: 'ask for a film or series' },
  { href: `https://reference.${APEX}`, name: 'Reference', what: 'how the films connect' },
  { href: `https://streaming.${APEX}`, name: 'Streaming', what: 'watch what is already here' },
];

// ONE_DOMAIN (T10): everything is on this address; only Watch is another host (Jellyfin)
const PLACES_ONE = [
  { href: '/', name: 'Home', what: 'start here' },
  { href: '/catalog', name: 'Catalog', what: 'find a film or series' },
  { href: '/explore', name: 'Explore', what: 'how the films connect' },
  { href: `https://streaming.${APEX}`, name: 'Watch', what: 'watch what is already here' },
];

export default async function NotFound() {
  const one = await oneDomain();
  const places = one ? PLACES_ONE : PLACES;
  const legal = one ? '' : `https://${APEX}`;
  return (
    <div className={`lp-root ${font.className}`}>
      <main className="lg-404">
        <h1>This page isn&apos;t here</h1>
        <p className="lg-lede">
          The address may be mistyped, or the page may have moved. Here is everything Surflix has.
        </p>

        <div className="lg-404-links">
          {places.map((p) => (
            <a key={p.href} href={p.href}>
              <strong>{p.name}</strong>
              <span>{p.what}</span>
            </a>
          ))}
        </div>

        <nav className="lg-foot">
          <a href={`${legal}/terms`}>Terms of Use</a>
          <a href={`${legal}/privacy`}>Privacy Notice</a>
          <a href="mailto:admin@surflix.my.id">admin@surflix.my.id</a>
        </nav>
      </main>
    </div>
  );
}
