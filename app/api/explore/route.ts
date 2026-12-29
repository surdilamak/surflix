/**
 * GET /api/explore
 *
 * Numbers and poster previews for the Explore index cards. Public, read-only. Cached in memory for
 * 10 minutes (a response whose counts failed is not cached, so the next call retries).
 */
import { NextResponse } from 'next/server';
import { exploreStats, type ExploreStats } from '@/lib/connections';

export const dynamic = 'force-dynamic';

const TTL = 10 * 60 * 1000;
let cache: { data: ExploreStats; expiresAt: number } | null = null;

export async function GET() {
  if (cache && cache.expiresAt > Date.now()) {
    return NextResponse.json(cache.data, { headers: { 'X-Cache': 'HIT' } });
  }
  const data = await exploreStats();
  if (data.counts) cache = { data, expiresAt: Date.now() + TTL };
  return NextResponse.json(data, { headers: { 'X-Cache': 'MISS' } });
}
