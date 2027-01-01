/**
 * /me (IA stage 2): My Surflix, one page with every section. New path, so no flag: it ships dark
 * until the bar links to it.
 */
import type { Metadata } from 'next';
import { oneDomain } from '@/lib/nav-flag';
import { MeView } from '@/components/guest/me/me-view';
import { meMosaic } from '@/lib/me-mosaic';

export async function generateMetadata(): Promise<Metadata> {
  // IA v3 (ONE_DOMAIN): the account page is "Your account" (copy deck §15.1)
  return { title: (await oneDomain()) ? 'Your account' : 'My Surflix', robots: { index: false } };
}

export default async function MePage() {
  // ONE_DOMAIN: the signed-out panel's posters (SITEWIDE-DIRECTION §6.3); flag off: none, as before
  const mosaic = (await oneDomain()) ? await meMosaic() : undefined;
  return <MeView mosaic={mosaic} />;
}
