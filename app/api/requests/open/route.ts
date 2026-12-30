/**
 * GET /api/requests/open?type=movie&id=123
 *
 * Is there an open Surflix request for this title (from anyone)? Used by the Hub detail modal and the
 * trending hero to show "Already requested, on its way" instead of a Request button. Same "open"
 * definition as the duplicate block in POST /api/request. Returns only a boolean + status, never who asked.
 *
 * `inLibrary`: the title is in the LibraryTitle snapshot (the source of truth for "on Surflix"). The client
 * treats it as available (Watch) whatever Jellyseerr says, because lists built from our own tables carry no
 * Jellyseerr status at all.
 *
 * `following` is also set when there is no open Surflix request (title busy in Jellyseerr only).
 *
 * `closed` (title page): for a signed-in viewer only, their OWN newest request on this title when it ended
 * REJECTED or FAILED and nothing is open (with the admin note). Never set for anonymous visitors or for
 * someone else's request. Additive: old clients ignore it.
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getViewer } from '@/lib/viewer-session';
import { findGuestForViewer } from '@/lib/viewer-guest';
import { DUPLICATE_BLOCK_STATUSES as OPEN_STATUSES } from '@/lib/notifications';
import { isInLibrary } from '@/lib/library-overlay';
import type { ClosedRequest } from '@/lib/title-page-types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const type = req.nextUrl.searchParams.get('type');
  const id = Number(req.nextUrl.searchParams.get('id'));
  if ((type !== 'movie' && type !== 'tv') || !Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: 'Invalid params' }, { status: 400 });
  }
  try {
    const [row, inLibrary] = await Promise.all([
      prisma.request.findFirst({
        where: { tmdbId: id, mediaType: type, status: { in: OPEN_STATUSES } },
        select: { status: true },
        orderBy: { requestedAt: 'desc' },
      }),
      isInLibrary(id, type),
    ]);
    // For a signed-in viewer: do they follow the title, and is the open request theirs?
    let following = false;
    let mine = false;
    let closed: ClosedRequest | null = null;
    const viewer = await getViewer().catch(() => null);
    if (viewer) {
      // one read-only lookup, already resolved to the canonical guest (the same one notifications use)
      const guest = await findGuestForViewer(viewer);
      if (guest) {
        // `following` needs no open Surflix request: a title that is only busy in Jellyseerr can be followed too
        // (POST /api/follow). `mine` still needs an open request of their own. `closed` only when nothing is open.
        const [f, own, newest] = await Promise.all([
          prisma.titleFollow.findUnique({
            where: { guestId_tmdbId_mediaType: { guestId: guest.id, tmdbId: id, mediaType: type } },
            select: { id: true },
          }),
          row
            ? prisma.request.findFirst({
                where: { guestId: guest.id, tmdbId: id, mediaType: type, status: { in: OPEN_STATUSES } },
                select: { id: true },
              })
            : Promise.resolve(null),
          row
            ? Promise.resolve(null)
            : prisma.request.findFirst({
                where: { guestId: guest.id, tmdbId: id, mediaType: type },
                select: { status: true, adminNote: true },
                orderBy: { requestedAt: 'desc' },
              }),
        ]);
        following = !!f;
        mine = !!own;
        if (newest && (newest.status === 'REJECTED' || newest.status === 'FAILED')) {
          closed = { status: newest.status, adminNote: newest.adminNote ?? null };
        }
      }
    }
    return NextResponse.json({ open: !!row, status: row?.status ?? null, following, mine, inLibrary, closed }, { headers: viewer ? { 'Cache-Control': 'private, no-store' } : undefined });
  } catch (err) {
    console.error('[GET /api/requests/open]', (err as Error).message);
    return NextResponse.json({ open: false, status: null, following: false, mine: false, inLibrary: false, closed: null }, { status: 500 });
  }
}
