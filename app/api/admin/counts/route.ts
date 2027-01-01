/**
 * GET /api/admin/counts
 *
 * Lightweight numbers for the badges in the admin navigation: pending requests, connections awaiting review, downloads in progress,
 * and (2027-01-01, additive) live announcements, for the nav's green dot.
 */
import { NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/session';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const now = new Date();
  const [pendingRequests, reviewQueue, downloading, liveAnnouncements] = await Promise.all([
    prisma.request.count({ where: { status: 'PENDING_ADMIN' } }),
    prisma.filmConnection.count({ where: { status: 'PENDING_REVIEW' } }),
    prisma.request.count({ where: { status: { in: ['PROCESSING', 'ON_SCHEDULE', 'APPROVED'] } } }),
    prisma.announcement
      .count({
        where: {
          status: 'published',
          AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }],
        },
      })
      .catch(() => 0),
  ]);
  return NextResponse.json({ pendingRequests, reviewQueue, downloading, liveAnnouncements });
}
