/**
 * Reference Portal — Galaxy: the whole library as one sky.
 * IA stage 2 round 2 (navV2): the new chrome (Figma 109:4064 / 109:4646 / 117:4127 / 118:4196).
 */
import { navV2 } from '@/lib/nav-flag';
import { GalaxyPage } from '@/components/connections/galaxy-page';

export default async function Page() {
  return <GalaxyPage v2={await navV2()} />;
}
