/**
 * GET /api/explore
 *
 * Numbers and poster previews for the Explore index. Public, read-only. Cached in memory for
 * 10 minutes (a response whose counts failed is not cached, so the next call retries).
 * SITEWIDE-DIRECTION §5.4 adds `previews.pair` (door 1, rotates per day) and up to 10 saga items; every field
 * that was there before keeps its shape. (`previews.newest` was dropped with the New on Surflix shelf.)
 */
import { NextResponse } from 'next/server';
import { exploreStats, type ExploreStats } from '@/lib/connections';
import { getExplorePair } from '@/lib/landing-data';

export const dynamic = 'force-dynamic';

const TTL = 10 * 60 * 1000;
let cache: { data: ExploreStats; expiresAt: number } | null = null;

export async function GET() {
  if (cache && cache.expiresAt > Date.now()) {
    return NextResponse.json(cache.data, { headers: { 'X-Cache': 'HIT' } });
  }
  const data = await exploreStats();
  try {
    data.previews.pair = await getExplorePair();
  } catch (err) {
    console.error('[explore] pair failed:', (err as Error).message);
    data.previews.pair = null;
  }
  if (data.counts) cache = { data, expiresAt: Date.now() + TTL };
  return NextResponse.json(data, { headers: { 'X-Cache': 'MISS' } });
}
