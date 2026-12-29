/**
 * /library: server switch on the IA stage 2 nav flag. v1 renders the old page body unchanged;
 * v2 sends the guest to Browse (307).
 */
import { redirect } from 'next/navigation';
import { navV2 } from '@/lib/nav-flag';
import LibraryLegacy from '@/components/guest/legacy/library-legacy';

export const dynamic = 'force-dynamic';

export default async function LibraryPage() {
  if (await navV2()) redirect('/browse?scope=on&sort=new');
  return <LibraryLegacy />;
}
