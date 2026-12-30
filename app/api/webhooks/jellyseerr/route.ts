/**
 * POST /api/webhooks/jellyseerr
 *
 * Webhook receiver from Jellyseerr.
 * Setup in Jellyseerr: Settings → Notifications → Webhook
 *   URL: the internal http://192.168.68.8:3737/api/webhooks/jellyseerr (no public hostname needed),
 *        or https://surflix.my.id/api/webhooks/jellyseerr. /api is never redirected.
 *   Auth Header: Bearer <WEBHOOK_SECRET>
 *
 * Events we listen to:
 * - MEDIA_AVAILABLE → film is already ready in Jellyfin
 * - MEDIA_FAILED → download failed
 */

import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { sendAvailableNotification } from '@/lib/email';
import { notifyRequestFailed } from '@/lib/telegram';
import { ACTIVE_STATUSES, markAvailable, notifyOrphanFollowers, notifyRequestStatus } from '@/lib/notifications';
import { scheduleLibrarySync } from '@/lib/library-sync';

async function pushIfChanged(
  request: { id: string; guestId: string; tmdbId: number; mediaType: string; title: string; posterPath?: string | null; adminNote?: string | null },
  newStatus: string,
  prevStatus: string
) {
  if (newStatus === prevStatus) return;
  await notifyRequestStatus(request, newStatus, request.adminNote ?? null);
}

export async function POST(req: NextRequest) {
  // Verify webhook secret
  const authHeader = req.headers.get('authorization');
  const secret = process.env.WEBHOOK_SECRET;
  // Without a secret, "Bearer undefined" would get through: reject everything if it isn't set.
  if (!secret || authHeader !== `Bearer ${secret}`) {
    console.warn(`[Webhook] 401: ${!secret ? 'WEBHOOK_SECRET is not set on the server' : authHeader ? 'Authorization header does not match' : 'missing Authorization header'}`);
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let payload;
  try {
    payload = await req.json();
  } catch {
    console.warn('[Webhook] 400: body is not valid JSON');
    return NextResponse.json({ error: 'Invalid payload' }, { status: 400 });
  }

  const event = payload.notification_type;
  const media = payload.media;

  // Seerr's "Test" button sends TEST_NOTIFICATION without a media object. Answer 200 so the test reads as
  // successful in Seerr (it treats any non-2xx as failed) and leave a trace in the log and EventLog.
  if (!media && /test/i.test(String(event ?? ''))) {
    console.log('[Webhook] test notification received, auth OK');
    await prisma.eventLog.create({ data: { type: `jellyseerr.${event}`, payload: JSON.stringify(payload) } });
    return NextResponse.json({ ok: true, test: true });
  }

  if (!event || !media) {
    console.warn(`[Webhook] 400: missing ${!event ? 'notification_type' : 'media'} (keys: ${Object.keys(payload ?? {}).join(',')})`);
    return NextResponse.json({ error: 'Missing event/media' }, { status: 400 });
  }

  await prisma.eventLog.create({
    data: {
      type: `jellyseerr.${event}`,
      payload: JSON.stringify(payload),
    },
  });

  // A new title entered the library -> refresh the snapshot (portal search + deep-link).
  // Before the early-return below: also applies to titles that did not come from a Surflix request.
  if (event === 'MEDIA_AVAILABLE' || event === 'MEDIA_PARTIALLY_AVAILABLE') {
    scheduleLibrarySync();
  }

  // Find our request by tmdbId
  const tmdbId = parseInt(media.tmdbId);
  const mediaType = media.media_type;

  const requests = await prisma.request.findMany({
    where: {
      tmdbId,
      mediaType,
      status: { in: ACTIVE_STATUSES },
    },
    include: { guest: true },
  });

  if (requests.length === 0) {
    // Busy in Jellyseerr only (no Surflix request): followers still get their "ready" ping, once.
    // Partly available only counts for a series (a movie is either there or not).
    if (event === 'MEDIA_AVAILABLE' || (event === 'MEDIA_PARTIALLY_AVAILABLE' && mediaType === 'tv')) {
      const n = await notifyOrphanFollowers({ tmdbId, mediaType }, { title: media.title || media.name });
      if (n > 0) console.log(`[Webhook] ${event}: notified ${n} follower(s) of ${mediaType}:${tmdbId}`);
    }
    console.log(`[Webhook] ${event}: no active request for ${mediaType}:${tmdbId} (ignored)`);
    return NextResponse.json({ message: 'No matching request' });
  }

  switch (event) {
    case 'MEDIA_APPROVED':
    case 'MEDIA_AUTO_APPROVED':
      // Jellyseerr approved → ON_SCHEDULE (waiting for Radarr/Sonarr to start)
      for (const r of requests) {
        if (r.status === 'APPROVED') {
          await prisma.request.update({
            where: { id: r.id },
            data: { status: 'ON_SCHEDULE' },
          });
          await pushIfChanged(r, 'ON_SCHEDULE', r.status);
        }
      }
      break;

    case 'MEDIA_PENDING':
      // Pending in Jellyseerr (before approval there) - keep our status
      break;

    case 'MEDIA_AVAILABLE':
      // Same shared function as the library-sync reconcile: status + inbox + push exactly once
      const flippedIds = new Set(await markAvailable({ tmdbId, mediaType }, { requestIds: requests.map((r) => r.id) }));
      // E-mail only the requests this call actually flipped (a racing sync may have done it already)
      for (const r of requests.filter((x) => flippedIds.has(x.id))) {
        sendAvailableNotification({
          to: r.guest.email,
          guestName: r.guest.name,
          title: r.title,
          mediaType: r.mediaType as 'movie' | 'tv',
        }).catch(console.error);
      }
      break;

    case 'MEDIA_PARTIALLY_AVAILABLE':
      for (const r of requests) {
        await prisma.request.update({
          where: { id: r.id },
          data: { status: 'PARTIALLY_AVAILABLE' },
        });
        await pushIfChanged(r, 'PARTIALLY_AVAILABLE', r.status);
      }
      break;

    case 'MEDIA_FAILED':
      for (const r of requests) {
        await prisma.request.update({
          where: { id: r.id },
          data: { status: 'FAILED' },
        });
        await pushIfChanged(r, 'FAILED', r.status);
      }
      notifyRequestFailed({
        title: media.title || media.name,
        reason: payload.message || 'Unknown',
      }).catch(console.error);
      break;

    default:
      // Other events (DOWNLOAD_STARTED etc.) — opportunistic upgrade to PROCESSING
      if (event.includes('DOWNLOAD') || event.includes('GRABBED')) {
        for (const r of requests) {
          if (r.status === 'ON_SCHEDULE' || r.status === 'APPROVED') {
            await prisma.request.update({
              where: { id: r.id },
              data: { status: 'PROCESSING' },
            });
            await pushIfChanged(r, 'PROCESSING', r.status);
          }
        }
      }
      break;
  }

  return NextResponse.json({ success: true, processed: requests.length });
}
