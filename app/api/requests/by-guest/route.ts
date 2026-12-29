/**
 * GET /api/requests/by-guest?id=<guestId>
 *
 * GET /api/requests/by-guest?id=<guestId>&count=open  ->  { open: number }  (no list, no writes)
 *
 * Get list of requests by guestId (from cookie/localStorage).
 * No auth — guestId itself is the proof of ownership.
 *
 * Rationale: guestId is generated server-side, returned to the client on the first request,
 * client saves it in localStorage. Only a client that has that ID can look it up.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { jellyfinIdsFor } from '@/lib/library-links';
import { resolveCanonicalGuestId, touchGuestLang } from '@/lib/guest';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get('id');

  if (!id) {
    return NextResponse.json({ error: 'Guest ID required' }, { status: 400 });
  }

  try {
    const canonicalId = await resolveCanonicalGuestId(id);
    if (!canonicalId) {
      return NextResponse.json({ requests: [], guest: null });
    }

    if (searchParams.get('count') === 'open') {
      const open = await prisma.request.count({
        where: { guestId: canonicalId, status: { in: ['PENDING_ADMIN', 'APPROVED', 'ON_SCHEDULE', 'PROCESSING'] } },
      });
      return NextResponse.json({ open });
    }

    await touchGuestLang(canonicalId, req.cookies.get('surflix_lang')?.value);

    const guest = await prisma.guest.findUnique({
      where: { id: canonicalId },
      include: {
        requests: {
          orderBy: { requestedAt: 'desc' },
          select: {
            id: true,
            tmdbId: true,
            title: true,
            mediaType: true,
            posterPath: true,
            backdropPath: true,
            releaseDate: true,
            status: true,
            requestedAt: true,
            approvedAt: true,
            rejectedAt: true,
            availableAt: true,
            adminNote: true,
          },
        },
      },
    });

    if (!guest) {
      return NextResponse.json({ requests: [], guest: null });
    }

    // jellyfinId only for titles that can be watched (AVAILABLE / PARTIALLY_AVAILABLE); one query for the list
    const watchable = guest.requests.filter((r) => r.status === 'AVAILABLE' || r.status === 'PARTIALLY_AVAILABLE');
    const jf = await jellyfinIdsFor(watchable);
    return NextResponse.json({
      guest: { name: guest.name, canonicalId: guest.id },
      requests: guest.requests.map((r) => ({
        ...r,
        jellyfinId: watchable.includes(r) ? (jf.get(`${r.mediaType}:${r.tmdbId}`) ?? null) : null,
      })),
    });
  } catch (err: any) {
    console.error('[Requests by Guest] Error:', err.message);
    // 500, not an empty list: the client must show an error instead of "nothing requested yet"
    return NextResponse.json({ error: 'Could not load requests' }, { status: 500 });
  }
}
