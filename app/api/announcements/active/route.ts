/**
 * GET /api/announcements/active?lang=en|id
 * Announcements that are published, inside their window and meant for this visitor (signed in or not).
 * Varies by session cookie and clock, so it is never cached (private, no-store). Text is already in `lang`
 * (ID falls back to EN per field). Dismissal is client-side, keyed by `key`.
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { langOf, toPublic } from '@/lib/announcements';
import { getViewer } from '@/lib/viewer-session';

export const dynamic = 'force-dynamic';
const MAX_ITEMS = 5;

export async function GET(req: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
  try {
    const now = new Date();
    const signedIn = !!(await getViewer());
    const rows = await prisma.announcement.findMany({
      where: {
        status: 'published',
        AND: [
          { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
          { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
          { audience: { in: ['everyone', signedIn ? 'signed_in' : 'signed_out'] } },
        ],
      },
      orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
      take: MAX_ITEMS,
    });
    const lang = langOf(req.nextUrl.searchParams.get('lang'));
    return NextResponse.json({ items: rows.map((r) => toPublic(r, lang)) }, { headers });
  } catch {
    // an announcement glitch must never break a page: the client just shows nothing
    return NextResponse.json({ items: [] }, { headers });
  }
}
