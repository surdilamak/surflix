/**
 * Reference home. IA stage 2 (navV2): the Connections index (Figma 105:3650 / 105:3923);
 * otherwise the v1 home (ring hero, contact sheet, how to read, A–Z), unchanged.
 */
import { navV2 } from '@/lib/nav-flag';
import { ReferenceHomeV1 } from '@/components/connections/reference-home-v1';
import { ConnectionsIndexV2 } from '@/components/connections/v2/connections-index';

export default async function ReferensiHomePage() {
  return (await navV2()) ? <ConnectionsIndexV2 /> : <ReferenceHomeV1 />;
}
