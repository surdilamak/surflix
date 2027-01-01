/**
 * /me: "Your account", one page with every section.
 */
import type { Metadata } from 'next';
import { MeView } from '@/components/guest/me/me-view';
import { meMosaic } from '@/lib/me-mosaic';

export async function generateMetadata(): Promise<Metadata> {
  // the account page is "Your account" (copy deck §15.1)
  return { title: 'Your account', robots: { index: false } };
}

export default async function MePage() {
  // the signed-out panel's posters (SITEWIDE-DIRECTION §6.3)
  const mosaic = await meMosaic();
  return <MeView mosaic={mosaic} />;
}
