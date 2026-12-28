/**
 * GET /api/requests/open?type=movie&id=123
 *
 * Is there an open Surflix request for this title (from anyone)? Used by the Hub detail modal and the
 * trending hero to show "Already requested, on its way" instead of a Request button. Same "open"
 * definition as the duplicate block in POST /api/request. Returns only a boolean + status, never who asked.
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

const OPEN_STATUSES = ['PENDING_ADMIN', 'APPROVED', 'ON_SCHEDULE', 'PROCESSING'];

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
    return NextResponse.json({ open: !!row, status: row?.status ?? null });
  } catch (err) {
    console.error('[GET /api/requests/open]', (err as Error).message);
    return NextResponse.json({ open: false, status: null }, { status: 500 });
  }
}
