/**
 * POST /api/push/subscribe
 *
 * Save Web Push subscription for guestId (follow alias chain to canonical).
 * Idempotent — if the endpoint already exists, update guestId + lastUsed.
 *
 * One-domain mode: a subscribe from the apex origin removes this guest's other subscriptions with the
 * same userAgent (the same device's old request.* / reference.* subscription), so one device gets one
 * push. No schema change. Off while ONE_DOMAIN is off.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { resolveCanonicalGuestId, touchGuestLang } from '@/lib/guest';
import { HOST_COOKIE, oneDomainFrom } from '@/lib/one-domain';
import { hostKind } from '@/lib/site-paths';

const schema = z.object({
  guestId: z.string().min(1),
  endpoint: z.string().url(),
  keys: z.object({
    p256dh: z.string().min(1),
    auth: z.string().min(1),
  }),
  userAgent: z.string().optional(),
});

function originIsApex(req: NextRequest): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return false;
  try {
    return hostKind(new URL(origin).hostname) === 'apex';
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  let body;
  try {
    body = schema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: 'Input gak valid' }, { status: 400 });
  }

  const canonicalId = await resolveCanonicalGuestId(body.guestId);
  if (!canonicalId) {
    return NextResponse.json({ error: 'Guest gak ditemukan' }, { status: 404 });
  }

  await touchGuestLang(canonicalId, req.cookies.get('surflix_lang')?.value);

  const sub = await prisma.pushSubscription.upsert({
    where: { endpoint: body.endpoint },
    create: {
      guestId: canonicalId,
      endpoint: body.endpoint,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      userAgent: body.userAgent,
    },
    update: {
      guestId: canonicalId,
      p256dh: body.keys.p256dh,
      auth: body.keys.auth,
      userAgent: body.userAgent,
      lastUsed: new Date(),
    },
  });

  if (body.userAgent && oneDomainFrom(req.cookies.get(HOST_COOKIE)?.value) && originIsApex(req)) {
    await prisma.pushSubscription.deleteMany({
      where: { guestId: canonicalId, userAgent: body.userAgent, NOT: { endpoint: body.endpoint } },
    });
  }

  return NextResponse.json({ success: true, id: sub.id });
}
