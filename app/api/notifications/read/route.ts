/**
 * POST /api/notifications/read   { ids: string[] } | { all: true }
 * Marks inbox items of the signed-in guest as read. Returns the new unread count.
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { getViewer } from '@/lib/viewer-session';
import { guestForViewer } from '@/lib/viewer-guest';

const schema = z.union([z.object({ all: z.literal(true) }), z.object({ ids: z.array(z.string()).min(1).max(100) })]);

export async function POST(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: 'Sign in required.', code: 'needsLogin' }, { status: 401 });

  let body;
  try {
    body = schema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: 'Invalid request body.', code: 'invalid' }, { status: 400 });
  }
  const guest = await guestForViewer(viewer, undefined, undefined);
  await prisma.notification.updateMany({
    where: { guestId: guest.id, readAt: null, ...('all' in body ? {} : { id: { in: body.ids } }) },
    data: { readAt: new Date() },
  });
  const unread = await prisma.notification.count({ where: { guestId: guest.id, readAt: null } });
  return NextResponse.json({ success: true, unread });
}
