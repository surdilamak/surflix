/**
 * Reference Portal — Watch order, index: all sagas that have a watch order.
 * Sagas are built from story relations (universe/remake), so every title that has a
 * real order is guaranteed to be here. Data is prepared on the server so it can be indexed.
 */
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { listSagas } from '@/lib/connections';
import { SagaIndexV2 } from '@/components/connections/v2/saga-index';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Watch order · Surflix Reference',
  description: 'Where to start a saga on Surflix: follow it in story order or in release order, with the spin-offs branching off the main line.',
};

export default async function WatchOrderIndexPage({ searchParams }: { searchParams: Promise<{ saga?: string }> }) {
  const { saga } = await searchParams;
  if (saga) {
    // old ?saga= link (reached as /explore/order?saga=x): the public URL
    redirect(`/explore/order/${encodeURIComponent(saga)}`);
  }
  const jellyfinUrl = (process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '').replace(/\/+$/, '');
  // round 2, Uli M5: the in-place filter matches member titles too, so every saga ships all its titles' names
  // (about 10 KB for the whole library); the cards keep the first 9 posters (Figma 106:3796 / 106:3975)
  const full = await listSagas(1000).catch(() => []);
  const members: Record<string, string[]> = {};
  for (const s of full) members[s.id] = s.entries.map((e) => e.title);
  const sagas = full.map((s) => ({ ...s, entries: s.entries.slice(0, 9) }));
  return <SagaIndexV2 sagas={sagas} jellyfinUrl={jellyfinUrl} members={members} />;
}
