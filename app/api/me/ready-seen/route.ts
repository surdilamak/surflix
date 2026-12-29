/**
 * POST /api/me/ready-seen
 *
 * Marks the viewer's ready requests as seen (clears the account dot). Body, one of:
 *   { all: true }                      the person opened /me/requests
 *   { tmdbId: number, mediaType }      the person opened that title after it became ready
 * Only touches the viewer's own requests that are ready and not yet seen. Idempotent.
 * Response: the new summary `{ open, ready, unseenReady }`.
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { getViewer } from '@/lib/viewer-session';
import { findGuestForViewer } from '@/lib/viewer-guest';
import { READY_STATUSES, summaryFor } from '@/lib/ready-seen';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'private, no-store' };

const schema = z.union([
  z.object({ all: z.literal(true) }),
  z.object({ tmdbId: z.number().int().positive(), mediaType: z.enum(['movie', 'tv']) }),
]);

export async function POST(req: NextRequest) {
  const viewer = await getViewer().catch(() => null);
  if (!viewer) {
    return NextResponse.json({ error: 'Sign in to see your requests.', code: 'needsLogin' }, { status: 401, headers: NO_STORE });
  }
  let body;
  try {
    body = schema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: 'Invalid request body.', code: 'invalid' }, { status: 400, headers: NO_STORE });
  }
  try {
    const guest = await findGuestForViewer(viewer);
    if (!guest) return NextResponse.json({ open: 0, ready: 0, unseenReady: 0 }, { headers: NO_STORE });
    await prisma.request.updateMany({
      where: {
        guestId: guest.id,
        status: { in: READY_STATUSES },
        readySeenAt: null,
        ...('all' in body ? {} : { tmdbId: body.tmdbId, mediaType: body.mediaType }),
      },
      data: { readySeenAt: new Date() },
    });
    return NextResponse.json(await summaryFor(guest.id), { headers: NO_STORE });
  } catch (err: any) {
    console.error('[me/ready-seen] failed:', err.message);
    return NextResponse.json({ error: 'Could not save', code: 'server' }, { status: 500, headers: NO_STORE });
  }
}
