/**
 * POST /api/admin/reject
 *
 * Admin reject request → status REJECTED → notify guest.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { requireAdmin } from '@/lib/session';
import { sendRejectionNotification } from '@/lib/email';
import { notifyRequestStatus } from '@/lib/notifications';

const schema = z.object({
  requestId: z.string().cuid(),
  reason: z.string().max(500).optional(),
});

export async function POST(req: NextRequest) {
  try {
    await requireAdmin();
  } catch {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body;
  try {
    body = schema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: 'Input gak valid' }, { status: 400 });
  }

  // Atomic: only a PENDING_ADMIN request can be rejected (a double click or stale tab changes nothing)
  const res = await prisma.request.updateMany({
    where: { id: body.requestId, status: 'PENDING_ADMIN' },
    data: { status: 'REJECTED', rejectedAt: new Date(), adminNote: body.reason },
  });
  if (res.count === 0) {
    const exists = await prisma.request.findUnique({ where: { id: body.requestId }, select: { id: true } });
    if (!exists) return NextResponse.json({ error: 'Request gak ditemukan' }, { status: 404 });
    return NextResponse.json({ error: 'Request ini bukan lagi PENDING_ADMIN' }, { status: 400 });
  }
  const updated = await prisma.request.findUniqueOrThrow({ where: { id: body.requestId }, include: { guest: true } });

  await prisma.eventLog.create({
    data: {
      type: 'request.rejected',
      payload: JSON.stringify({ requestId: updated.id, reason: body.reason }),
    },
  });

  // Notify guest
  sendRejectionNotification({
    to: updated.guest.email,
    guestName: updated.guest.name,
    title: updated.title,
    reason: body.reason,
  }).catch((err) => console.error('[Email notify failed]', err));

  await notifyRequestStatus(updated, 'REJECTED', body.reason ?? null);

  return NextResponse.json({ success: true, request: updated });
}
