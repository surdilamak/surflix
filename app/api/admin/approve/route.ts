/**
 * POST /api/admin/approve
 *
 * Admin approve request → forward to Jellyseerr → status PROCESSING.
 * Jellyseerr will auto-create it in Radarr/Sonarr.
 *
 * Errors carry a `code` so the admin toast can name the cause (UX audit 2027-01 m6):
 *  - `jellyseerr_not_configured` (503): JELLYSEERR_URL or JELLYSEERR_API_KEY is empty; Retry cannot help.
 *  - `jellyseerr_unreachable` (502): a network error or a timeout (no HTTP answer); a Retry may help after an outage.
 *  - `jellyseerr_rejected` (502, with `upstream`): Jellyseerr answered with an HTTP error. A 4xx is permanent, so the
 *    admin page offers no Retry for it; a 5xx keeps Retry. Anything else (a bug, not the network) is also `rejected`.
 *  - `already` (400, with `status`): the request is no longer pending.
 * Each `error` is one sentence with one final period; the client adds its own words around it.
 */

import { NextRequest, NextResponse } from 'next/server';
import axios from 'axios';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { jellyseerr } from '@/lib/jellyseerr';
import { requireAdmin } from '@/lib/session';
import { sendApprovalNotification } from '@/lib/email';
import { notifyRequestStatus } from '@/lib/notifications';

const schema = z.object({
  requestId: z.string().cuid(),
  seasons: z.union([z.array(z.number()), z.literal('all')]).optional(),
  is4k: z.boolean().optional(),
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
  } catch (err) {
    return NextResponse.json({ error: 'Invalid input' }, { status: 400 });
  }

  // 1. Get request
  const request = await prisma.request.findUnique({
    where: { id: body.requestId },
    include: { guest: true },
  });

  if (!request) {
    return NextResponse.json({ error: 'Request not found' }, { status: 404 });
  }

  if (request.status !== 'PENDING_ADMIN') {
    return NextResponse.json(
      { error: `This request is already ${request.status}, so it cannot be approved again.`, code: 'already', status: request.status },
      { status: 400 }
    );
  }

  if (!process.env.JELLYSEERR_URL || !process.env.JELLYSEERR_API_KEY) {
    return NextResponse.json({ error: "Jellyseerr isn't connected.", code: 'jellyseerr_not_configured' }, { status: 503 });
  }

  // 2. Forward to Jellyseerr
  let jellyseerrResponse;
  try {
    jellyseerrResponse = await jellyseerr.createRequest({
      mediaType: request.mediaType as 'movie' | 'tv',
      mediaId: request.tmdbId,
      seasons: request.mediaType === 'tv' ? body.seasons || 'all' : undefined,
      is4k: body.is4k,
    });
  } catch (err: any) {
    console.error('[Approve] Jellyseerr create request failed:', err.message);
    // only a real network failure or timeout counts as "not answering" (code review F4): an axios error with no
    // HTTP response. A TypeError in our own code must not read as an outage with a Retry.
    const unreachable = axios.isAxiosError(err) && !err.response;
    const upstream = axios.isAxiosError(err) ? err.response?.status ?? null : null;
    return NextResponse.json(
      unreachable
        ? { error: "Jellyseerr isn't answering.", code: 'jellyseerr_unreachable' }
        : { error: "Jellyseerr didn't accept the request.", code: 'jellyseerr_rejected', upstream },
      { status: 502 }
    );
  }

  // 3. Update DB — set ON_SCHEDULE because it has entered Jellyseerr but the download has not started yet
  const updated = await prisma.request.update({
    where: { id: body.requestId },
    data: {
      status: 'ON_SCHEDULE',
      approvedAt: new Date(),
      jellyseerrRequestId: jellyseerrResponse.id,
      jellyseerrMediaId: jellyseerrResponse.media?.id,
    },
    include: { guest: true },
  });

  // 4. Event log
  await prisma.eventLog.create({
    data: {
      type: 'request.approved',
      payload: JSON.stringify({
        requestId: updated.id,
        jellyseerrRequestId: jellyseerrResponse.id,
      }),
    },
  });

  // 5. Notify guest via email (fire and forget)
  sendApprovalNotification({
    to: updated.guest.email,
    guestName: updated.guest.name,
    title: updated.title,
    mediaType: updated.mediaType as 'movie' | 'tv',
  }).catch((err) => console.error('[Email notify failed]', err));

  // 6. Web Push (fire and forget)
  await notifyRequestStatus(updated, 'ON_SCHEDULE');

  return NextResponse.json({ success: true, request: updated });
}
