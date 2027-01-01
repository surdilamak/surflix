/**
 * /me/<section> (IA stage 2): the same My Surflix page, scrolled to and marking one section.
 * /me/requests is also where the old /requests redirects.
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { MeView } from '@/components/guest/me/me-view';
import { meMosaic } from '@/lib/me-mosaic';
import { ME_SECTIONS, type MeSectionKey } from '@/components/guest/me/sections';

export async function generateMetadata(): Promise<Metadata> {
  // the account page is "Your account" (copy deck §15.1)
  return { title: 'Your account', robots: { index: false } };
}

export default async function MeSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!ME_SECTIONS.some((s) => s.key === section)) notFound();
  const mosaic = await meMosaic();
  return <MeView section={section as MeSectionKey} mosaic={mosaic} />;
}
