/**
 * /browse: server switch on the IA stage 2 nav flag. v1 renders the old page body unchanged
 * (components/guest/legacy/browse-legacy.tsx); v2 renders the one catalogue (components/guest/browse-view.tsx).
 */
import { navV2 } from '@/lib/nav-flag';
import BrowseLegacy from '@/components/guest/legacy/browse-legacy';
import { BrowseView } from '@/components/guest/browse-view';

export const dynamic = 'force-dynamic';

export default async function BrowsePage() {
  if (await navV2()) return <BrowseView />;
  return <BrowseLegacy />;
}
