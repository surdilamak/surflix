/**
 * GET /api/library?limit=60
 *
 * The real Surflix library for the Request Hub /library page: the LibraryTitle snapshot (synced from
 * Jellyfin), newest first. Same source and helper as Reference "Just added" (`recentTitles`), so the
 * two pages can never disagree.
 *
 * Returns { titles, total, pendingBackfill }:
 * - total = every title in the snapshot (also those without addedAt yet), so the page can say how big
 *   the library is even while dates are still being filled in.
 * - pendingBackfill = some titles have no addedAt yet; one background sync is scheduled (once per process).
 *
 * Errors return 500 so the page can show an error state instead of claiming the library is empty.
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { recentTitles } from '@/lib/connections';
import { scheduleLibrarySync } from '@/lib/library-sync';

export const dynamic = 'force-dynamic';

let backfillScheduled = false;

export async function GET(req: NextRequest) {
  const limit = Math.min(1500, Math.max(1, Number(req.nextUrl.searchParams.get('limit')) || 60));
  try {
    const [{ titles, pendingBackfill }, total] = await Promise.all([
      recentTitles(limit),
      prisma.libraryTitle.count(),
    ]);
    if (pendingBackfill && !backfillScheduled) {
      backfillScheduled = true;
      scheduleLibrarySync();
    }
    return NextResponse.json({ titles, total, pendingBackfill });
  } catch (err) {
    console.error('[GET /api/library]', (err as Error).message);
    return NextResponse.json({ error: 'Failed to read the library snapshot' }, { status: 500 });
  }
}
