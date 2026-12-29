/**
 * /trending: server switch on the IA stage 2 nav flag. v1 renders the old page body unchanged;
 * v2 sends the guest to Browse (307, so a rollback is never cached by browsers).
 */
import { redirect } from 'next/navigation';
import { navV2 } from '@/lib/nav-flag';
import TrendingLegacy from '@/components/guest/legacy/trending-legacy';

export const dynamic = 'force-dynamic';

export default async function TrendingPage() {
  if (await navV2()) redirect('/browse?scope=all&sort=trending');
  return <TrendingLegacy />;
}
