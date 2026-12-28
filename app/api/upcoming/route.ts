/**
 * GET /api/upcoming
 *
 * TMDB upcoming movies via Jellyseerr.
 * Cached for 30 minutes.
 */

import { NextResponse } from 'next/server';
import { jellyseerr } from '@/lib/jellyseerr';
import { markOnSurflix } from '@/lib/library-overlay';

// Must be dynamic: without this Next freezes the result at build time (no Jellyseerr/DB)
export const dynamic = 'force-dynamic';

let cache: { data: any; expiresAt: number } | null = null;
const CACHE_TTL = 30 * 60 * 1000;

export async function GET() {
  if (cache && cache.expiresAt > Date.now()) {
    return NextResponse.json({ ...cache.data, results: await markOnSurflix(cache.data.results) });
  }

  try {
    const data = await jellyseerr.getUpcomingMovies(1);
    const response = { results: data.results || [] };
    cache = { data: response, expiresAt: Date.now() + CACHE_TTL };
    return NextResponse.json({ ...response, results: await markOnSurflix(response.results) });
  } catch (err: any) {
    console.error('[Upcoming API] Error:', err.message);
    // 502 so Home can show "could not load" instead of hiding the section
    return NextResponse.json({ results: [], error: 'Upcoming failed' }, { status: 502 });
  }
}
