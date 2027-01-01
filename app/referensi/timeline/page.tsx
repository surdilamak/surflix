/**
 * Reference Portal — Watch order, index: all sagas that have a watch order.
 * Sagas are built from story relations (universe/remake), so every title that has a
 * real order is guaranteed to be here. Data is prepared on the server so it can be indexed.
 */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { listSagas, sagaMembership } from '@/lib/connections';
import { SagaIndex } from '@/components/connections/saga-index';
import { SagaIndexV2 } from '@/components/connections/v2/saga-index';
import { navV2, oneDomain } from '@/lib/nav-flag';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Watch order · Surflix Reference',
  description: 'Where to start a saga on Surflix: follow it in story order or in release order, with the spin-offs branching off the main line.',
};

export default async function WatchOrderIndexPage({ searchParams }: { searchParams: Promise<{ saga?: string }> }) {
  const { saga } = await searchParams;
  if (saga) {
    // old ?saga= link; one-domain: the public URL (the relative path would resolve to /explore/timeline/x)
    if (await oneDomain()) redirect(`/explore/order/${encodeURIComponent(saga)}`);
    redirect(`./timeline/${saga}`);
  }
  const jellyfinUrl = (process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '').replace(/\/+$/, '');
  if (await oneDomain()) {
    // ONE_DOMAIN (round 2, Uli M5): the in-place filter matches member titles too, so every saga ships all its
    // titles' names (about 10 KB for the whole library); the cards keep the first 9 posters as before
    const full = await listSagas(1000).catch(() => []);
    const members: Record<string, string[]> = {};
    for (const s of full) members[s.id] = s.entries.map((e) => e.title);
    const sagas = full.map((s) => ({ ...s, entries: s.entries.slice(0, 9) }));
    return <SagaIndexV2 sagas={sagas} jellyfinUrl={jellyfinUrl} members={members} />;
  }
  const [sagas, membership] = await Promise.all([listSagas().catch(() => []), sagaMembership().catch(() => ({}))]);
  // IA stage 2 round 2: Figma 106:3796 / 106:3975 (v1 below unchanged)
  if (await navV2()) return <SagaIndexV2 sagas={sagas} jellyfinUrl={jellyfinUrl} />;
  return <SagaIndex sagas={sagas} membership={membership} jellyfinUrl={jellyfinUrl} />;
}
