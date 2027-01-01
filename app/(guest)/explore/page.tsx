/**
 * /explore (IA stage 2): the Explore index on the Hub host, dark like the rest of the app.
 * ONE_DOMAIN: the "three doors" page (SITEWIDE-DIRECTION §5, explore-doors.tsx). Flag off: the card grid as before.
 */
import { ExploreView } from '@/components/guest/explore-card';
import { ExploreDoors } from '@/components/guest/explore-doors';
import { oneDomain } from '@/lib/nav-flag';

export default async function ExplorePage() {
  return (await oneDomain()) ? <ExploreDoors /> : <ExploreView />;
}
