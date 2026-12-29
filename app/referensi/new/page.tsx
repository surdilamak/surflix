/**
 * Reference Portal — Just added: the newest titles in the library, rendered on the server so posters and titles
 * are already in the first HTML (indexable, fast to show). The view and language live in JustAddedView.
 */
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { navV2, oneDomain } from '@/lib/nav-flag';
import { refPublicPath } from '@/lib/site-paths';
import { recentTitles } from '@/lib/connections';
import { getServerId } from '@/lib/jellyfin';
import { scheduleLibrarySync } from '@/lib/library-sync';
import { JustAddedView } from '@/components/connections/just-added-view';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Just added · Surflix Reference',
  description: 'The newest films and series on Surflix, and which of them already have a connection map.',
};

let backfillScheduled = false;

export default async function JustAddedPage() {
  // IA stage 2: under the flag Just added lives in Browse, on the request host.
  // One-domain: the path map says where it went (/catalog?scope=on&sort=new on the same host).
  if (await oneDomain()) redirect(refPublicPath('/new'));
  if (await navV2()) {
    const h = await headers();
    const host = (h.get('x-forwarded-host') ?? h.get('host') ?? '').split(',')[0].toLowerCase();
    const proto = h.get('x-forwarded-proto')?.split(',')[0] ?? 'https';
    const target = '/browse?scope=on&sort=new';
    // Off the reference host (local dev) a relative path is enough.
    redirect(host.startsWith('reference.') ? `${proto}://request.${host.slice('reference.'.length)}${target}` : target);
  }
  const { titles, pendingBackfill } = await recentTitles(60).catch(() => ({ titles: [], pendingBackfill: false }));
  // New addedAt column: if not yet filled, fill it via one background sync (once per process)
  if (pendingBackfill && !backfillScheduled) {
    backfillScheduled = true;
    scheduleLibrarySync();
  }
  const jellyfinUrl = (process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '').replace(/\/+$/, '');
  const serverId = await getServerId().catch(() => undefined);
  return <JustAddedView rows={titles} jellyfinUrl={jellyfinUrl} serverId={serverId ?? undefined} now={Date.now()} />;
}
