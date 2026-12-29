/**
 * /me/<section> (IA stage 2): the same My Surflix page, scrolled to and marking one section.
 * /me/requests is also where the old /requests redirects under the flag.
 */
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { MeView } from '@/components/guest/me/me-view';
import { ME_SECTIONS, type MeSectionKey } from '@/components/guest/me/sections';

export const metadata: Metadata = { title: 'My Surflix', robots: { index: false } };

export default async function MeSectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!ME_SECTIONS.some((s) => s.key === section)) notFound();
  return <MeView section={section as MeSectionKey} />;
}
