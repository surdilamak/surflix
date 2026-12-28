/**
 * GET /api/requests/open?type=movie&id=123
 *
 * Is there an open Surflix request for this title (from anyone)? Used by the Hub detail modal and the
 * trending hero to show "Already requested, on its way" instead of a Request button. Same "open"
 * definition as the duplicate block in POST /api/request. Returns only a boolean + status, never who asked.
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getViewer } from '@/lib/viewer-session';
import { findGuestForViewer } from '@/lib/viewer-guest';
import { DUPLICATE_BLOCK_STATUSES as OPEN_STATUSES } from '@/lib/notifications';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const type = req.nextUrl.searchParams.get('type');
  const id = Number(req.nextUrl.searchParams.get('id'));
  if ((type !== 'movie' && type !== 'tv') || !Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Invalid params' }, { status: 400 });
  }
  try {
    const row = await prisma.request.findFirst({
      where: { tmdbId: id, mediaType: type, status: { in: OPEN_STATUSES } },
      select: { status: true },
      orderBy: { requestedAt: 'desc' },
    });
    // For a signed-in viewer: do they follow the title, and is the open request theirs?
    let following = false;
    let mine = false;
    const viewer = await getViewer().catch(() => null);
    if (viewer && row) {
      const guest = await findGuestForViewer(viewer); // read-only: no guest row is created or touched
      const [f, own] = guest ? await Promise.all([
        prisma.titleFollow.findUnique({
          where: { guestId_tmdbId_mediaType: { guestId: guest.id, tmdbId: id, mediaType: type } },
          select: { id: true },
        }),
        prisma.request.findFirst({
          where: { guestId: guest.id, tmdbId: id, mediaType: type, status: { in: OPEN_STATUSES } },
          select: { id: true },
        }),
      ]) : [null, null];
      following = !!f;
      mine = !!own;
    }
    return NextResponse.json({ open: !!row, status: row?.status ?? null, following, mine });
  } catch (err) {
    console.error('[GET /api/requests/open]', (err as Error).message);
    return NextResponse.json({ open: false, status: null, following: false, mine: false }, { status: 500 });
  }
}
