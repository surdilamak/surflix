/**
 * /me (IA stage 2): My Surflix, one page with every section. New path, so no flag: it ships dark
 * until the bar links to it.
 */
import type { Metadata } from 'next';
import { MeView } from '@/components/guest/me/me-view';

export const metadata: Metadata = { title: 'My Surflix', robots: { index: false } };

export default function MePage() {
  return <MeView />;
}
