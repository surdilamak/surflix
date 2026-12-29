/**
 * "Ready to watch" dot for the account menu (IA-V3 §10.6): no count, only a dot when a request has become
 * ready and the person has not opened it yet.
 *
 *   open       = requested + approved + on schedule + processing
 *   ready      = AVAILABLE or PARTIALLY_AVAILABLE
 *   unseenReady = ready and Request.readySeenAt is null
 *   seen       = the person opened /me/requests (all) or the title (one) after it became ready
 */
import { prisma } from './db';

export const OPEN_REQUEST_STATUSES = ['PENDING_ADMIN', 'APPROVED', 'ON_SCHEDULE', 'PROCESSING'];
export const READY_STATUSES = ['AVAILABLE', 'PARTIALLY_AVAILABLE'];

const MARKER = 'migration.readySeenAt';
let backfilled = false;

/**
 * Requests that were already ready before the column existed must not light the dot for everyone.
 * Runs once (an EventLog marker, so a restart does not repeat it): marks every ready row seen at its availableAt.
 */
export async function ensureReadySeenBackfill(): Promise<void> {
  if (backfilled) return;
  const done = await prisma.eventLog.findFirst({ where: { type: MARKER }, select: { id: true } });
  if (!done) {
    await prisma.eventLog.create({ data: { type: MARKER, payload: '{}' } });
    const now = new Date();
    const rows = await prisma.request.findMany({
      where: { status: { in: READY_STATUSES }, readySeenAt: null },
      select: { id: true, availableAt: true },
    });
    for (const r of rows) {
      await prisma.request.update({ where: { id: r.id }, data: { readySeenAt: r.availableAt ?? now } });
    }
  }
  backfilled = true;
}

export async function summaryFor(guestId: string) {
  await ensureReadySeenBackfill();
  const [open, ready, unseenReady] = await Promise.all([
    prisma.request.count({ where: { guestId, status: { in: OPEN_REQUEST_STATUSES } } }),
    prisma.request.count({ where: { guestId, status: { in: READY_STATUSES } } }),
    prisma.request.count({ where: { guestId, status: { in: READY_STATUSES }, readySeenAt: null } }),
  ]);
  return { open, ready, unseenReady };
}
