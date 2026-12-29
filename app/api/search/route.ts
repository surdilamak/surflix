/**
 * GET /api/search?q=...
 *
 * Smart search proxy to Jellyseerr.
 *
 * Parses the query to auto-detect:
 * - Year (4-digit) → filter results by release/air date
 * - Person name → expand person hits to their filmography (director, actor)
 *
 * Examples:
 * - "inception 2010"           → movies titled "inception" released 2010
 * - "christopher nolan"        → movies/TV where Nolan is in cast OR crew
 * - "christopher nolan 2014"   → Nolan's filmography filtered to 2014 (Interstellar)
 * - "2024"                     → recent movies/TV (year-only fallback)
 */

import { NextRequest, NextResponse } from 'next/server';
import { markOnSurflix } from '@/lib/library-overlay';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { smartSearch } from '@/lib/search';

export async function GET(req: NextRequest) {
  const ip = getClientIp(req.headers);

  const limit = await checkRateLimit({
    ipAddress: ip,
    endpoint: 'search',
    max: 60,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { error: 'Too many searches. Coba lagi nanti.' },
      { status: 429, headers: { 'X-RateLimit-Reset': limit.resetAt.toISOString() } }
    );
  }

  const { searchParams } = new URL(req.url);
  const rawQuery = searchParams.get('q')?.trim() || '';
  const page = parseInt(searchParams.get('page') || '1');

  if (rawQuery.length < 2) {
    return NextResponse.json({ error: 'Query min 2 karakter' }, { status: 400 });
  }

  try {
    const { results, page: outPage, totalPages } = await smartSearch(rawQuery, page);
    return NextResponse.json({
      results: await markOnSurflix(results),
      page: outPage,
      totalPages,
    });
  } catch (err: any) {
    console.error('[Search API] Error:', err.message);
    return NextResponse.json(
      { error: 'Search failed' },
      { status: 500 }
    );
  }
}
