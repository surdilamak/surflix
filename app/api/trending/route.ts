/**
 * GET /api/trending?page=1
 *
 * Weekly trending movies & TV from Jellyseerr.
 * Supports pagination (page param). Per-page cache of 1 hour.
 */

import { NextRequest, NextResponse } from 'next/server';
import { jellyseerr } from '@/lib/jellyseerr';
import { markOnSurflix } from '@/lib/library-overlay';

// Per-page cache
const cache = new Map<number, { data: any; expiresAt: number }>();
const CACHE_TTL = 60 * 60 * 1000;

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const page = Math.max(1, parseInt(searchParams.get('page') || '1'));

  const cached = cache.get(page);
  if (cached && cached.expiresAt > Date.now()) {
    // Overlay after the cache, so a fresh library sync shows up immediately
    const data = { ...cached.data, results: await markOnSurflix(cached.data.results) };
    return NextResponse.json(data, { headers: { 'X-Cache': 'HIT' } });
  }

  try {
    const data = await jellyseerr.getTrending(page);

    const results = data.results.filter(
      (item) => item.mediaType === 'movie' || item.mediaType === 'tv'
    );

    const response = {
      results,
      page: data.page || page,
      totalPages: data.totalPages || 1,
      hasMore: (data.page || page) < (data.totalPages || 1),
      cachedAt: new Date().toISOString(),
    };

    cache.set(page, { data: response, expiresAt: Date.now() + CACHE_TTL });

    return NextResponse.json(
      { ...response, results: await markOnSurflix(results) },
      { headers: { 'X-Cache': 'MISS' } },
    );
  } catch (err: any) {
    console.error('[Trending API] Error:', err.message);
    return NextResponse.json({ error: 'Gagal load trending' }, { status: 500 });
  }
}
