/**
 * GET /api/most-requested
 *
 * Return: aggregate request count per film/series.
 * Status: APPROVED, PROCESSING, AVAILABLE (everything that has ever been approved).
 * Min 2 requests to make the list.
 *
 * Each item carries a Jellyseerr-shaped mediaInfo.status so PosterCard shows the same badge as on the
 * other rows: 5 when a request for it reached AVAILABLE (4 for PARTIALLY_AVAILABLE), and 5 whenever the
 * title is in the LibraryTitle snapshot (markOnSurflix, applied after the cache).
 */

import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { markOnSurflix } from '@/lib/library-overlay';

// Must be dynamic: without this Next freezes the result at build time (no Jellyseerr/DB)
export const dynamic = 'force-dynamic';

// In-memory cache, 10 minutes
let cache: { data: any; expiresAt: number } | null = null;
const CACHE_TTL = 10 * 60 * 1000;

export async function GET() {
  if (cache && cache.expiresAt > Date.now()) {
    return NextResponse.json({ results: await markOnSurflix(cache.data.results) });
  }

  try {
    // Aggregate request counts by tmdbId + mediaType
    const grouped = await prisma.request.groupBy({
      by: ['tmdbId', 'mediaType'],
      where: {
        status: { in: ['APPROVED', 'PROCESSING', 'AVAILABLE', 'PARTIALLY_AVAILABLE'] },
      },
      _count: { id: true },
      orderBy: { _count: { id: 'desc' } },
      take: 20,
    });

    // Filter min 2 requests
    const qualified = grouped.filter((g) => g._count.id >= 2);

    // Fetch metadata for each item (taken from the first matching request)
    const results = await Promise.all(
      qualified.map(async (g) => {
        const req = await prisma.request.findFirst({
          where: { tmdbId: g.tmdbId, mediaType: g.mediaType },
          orderBy: { requestedAt: 'desc' },
          select: {
            tmdbId: true,
            mediaType: true,
            title: true,
            posterPath: true,
            backdropPath: true,
            overview: true,
            releaseDate: true,
            rating: true,
          },
        });
        if (!req) return null;

        // Has any request for this title reached the library? (badge without waiting for a sync)
        const done = await prisma.request.findFirst({
          where: { tmdbId: g.tmdbId, mediaType: g.mediaType, status: { in: ['AVAILABLE', 'PARTIALLY_AVAILABLE'] } },
          orderBy: { status: 'asc' }, // 'AVAILABLE' sorts before 'PARTIALLY_AVAILABLE'
          select: { status: true },
        });
        const mediaStatus = done ? (done.status === 'AVAILABLE' ? 5 : 4) : undefined;

        return {
          id: req.tmdbId,
          mediaType: req.mediaType,
          title: req.mediaType === 'movie' ? req.title : undefined,
          name: req.mediaType === 'tv' ? req.title : undefined,
          overview: req.overview,
          posterPath: req.posterPath,
          backdropPath: req.backdropPath,
          releaseDate: req.mediaType === 'movie' ? req.releaseDate : undefined,
          firstAirDate: req.mediaType === 'tv' ? req.releaseDate : undefined,
          voteAverage: req.rating,
          requestCount: g._count.id,
          mediaInfo: mediaStatus ? { id: 0, tmdbId: req.tmdbId, status: mediaStatus } : undefined,
        };
      })
    );

    const filtered = results.filter((r): r is NonNullable<typeof r> => r !== null);

    const response = { results: filtered };
    cache = { data: response, expiresAt: Date.now() + CACHE_TTL };

    return NextResponse.json({ results: await markOnSurflix(filtered) });
  } catch (err: any) {
    console.error('[Most Requested API] Error:', err.message);
    return NextResponse.json({ results: [] });
  }
}
