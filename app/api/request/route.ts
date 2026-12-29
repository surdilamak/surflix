/**
 * POST /api/request
 *
 * Submit a request for a film/series. Only signed-in Surflix accounts (401 otherwise); the name comes from
 * the account. The guestId returned in the response is saved to localStorage so My Requests keeps working.
 *
 * Flow:
 * 1. Validate input + rate limit per IP
 * 2. Upsert guest (by guestId from cookie/body, or create new)
 * 3. Check whether it already exists in the LibraryTitle snapshot or Jellyseerr
 * 4. Save to DB with status PENDING_ADMIN
 * 5. Send Telegram notif to admin
 *
 * Every error carries a `code` (alreadyAvailable, alreadyProcessing, alreadyRequested, needsLogin, invalid,
 * rateLimited, houseRule). The client translates the code through lib/i18n-hub.ts (`hub.err.<code>`); `error` is an
 * English fallback for logs and tools, never shown to visitors.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { jellyseerr, JELLYSEERR_STATUS } from '@/lib/jellyseerr';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';
import { notifyNewRequest } from '@/lib/telegram';
import { getYear } from '@/lib/utils';
import { getViewer } from '@/lib/viewer-session';
import { guestForViewer } from '@/lib/viewer-guest';
import { DUPLICATE_BLOCK_STATUSES } from '@/lib/notifications';
import { isHouseRuleBlocked, originCountriesOf } from '@/lib/house-rule';

type ErrorCode = 'alreadyAvailable' | 'alreadyProcessing' | 'alreadyRequested' | 'needsLogin' | 'invalid' | 'rateLimited' | 'houseRule';

function fail(code: ErrorCode, error: string, status: number, extra: Record<string, unknown> = {}) {
  // the boolean flag (e.g. `alreadyAvailable: true`) is kept for older clients that still read it
  return NextResponse.json({ error, code, [code]: true, ...extra }, { status });
}

/** Surflix statuses that mean a request for this title is still open (not rejected, failed or done). */
const OPEN_STATUSES = DUPLICATE_BLOCK_STATUSES;

const requestSchema = z.object({
  // the name is no longer taken from the form: it comes from the signed-in account
  guestName: z.string().optional(),
  guestId: z.string().optional(),
  guestNote: z.string().max(200).optional(),
  tmdbId: z.number().int().positive(),
  mediaType: z.enum(['movie', 'tv']),
  title: z.string().min(1),
  posterPath: z.string().optional().nullable(),
  backdropPath: z.string().optional().nullable(),
  overview: z.string().optional().nullable(),
  releaseDate: z.string().optional().nullable(),
  rating: z.number().optional().nullable(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req.headers);

  const limit = await checkRateLimit({ ipAddress: ip, endpoint: 'request' });
  if (!limit.allowed) {
    return fail('rateLimited', 'Too many requests from this IP, try again later.', 429, { resetAt: limit.resetAt });
  }

  // Only signed-in Surflix accounts can submit
  const viewer = await getViewer();
  if (!viewer) {
    return fail('needsLogin', 'Sign in with a Surflix account to request.', 401);
  }

  let body;
  try {
    body = requestSchema.parse(await req.json());
  } catch (err) {
    return fail('invalid', 'Invalid request body.', 400);
  }

  // 1a. The library snapshot is the source of truth for "on Surflix": refuse even when Jellyseerr
  //     disagrees or is down.
  const inLibrary = await prisma.libraryTitle.findUnique({
    where: { tmdbId_mediaType: { tmdbId: body.tmdbId, mediaType: body.mediaType } },
    select: { id: true },
  });
  if (inLibrary) {
    return fail('alreadyAvailable', 'Title is already in the library.', 409);
  }

  // 1b. Check in Jellyseerr — is it already in the library, downloading, or queued?
  try {
    const detail = await jellyseerr.getMediaDetail(body.mediaType, body.tmdbId);
    // House rule: made in Indonesia cannot be requested, whatever any flag says. Needs the Jellyseerr detail, so
    // it cannot be enforced while Jellyseerr is down (the request then waits in the admin queue, where it is rejected).
    if (isHouseRuleBlocked(originCountriesOf(detail))) {
      console.warn(`[Request API] house rule: blocked ${body.mediaType}:${body.tmdbId} (made in Indonesia)`);
      return fail('houseRule', 'Film dan serial buatan Indonesia tidak bisa direquest di Surflix.', 422);
    }
    const status = detail.mediaInfo?.status;
    if (status === JELLYSEERR_STATUS.AVAILABLE) {
      return fail('alreadyAvailable', 'Title is already available.', 409);
    }
    if (status === JELLYSEERR_STATUS.PROCESSING) {
      return fail('alreadyProcessing', 'Title is already downloading.', 409);
    }
    if (status === JELLYSEERR_STATUS.PENDING) {
      return fail('alreadyRequested', 'Title is already requested in Jellyseerr.', 409);
    }
  } catch (err) {
    console.warn('[Request API] Jellyseerr check failed, proceeding anyway');
  }

  // 2. The guest is the signed-in account (the earlier browser history is adopted the first time)
  const cookieLang = req.cookies.get('surflix_lang')?.value;
  const lang = cookieLang === 'en' || cookieLang === 'id' ? cookieLang : undefined;
  const guest = await guestForViewer(viewer, body.guestId, lang);

  // 3. Check for duplicates in our DB: any open request for this title, whoever made it
  const existing = await prisma.request.findFirst({
    where: {
      tmdbId: body.tmdbId,
      mediaType: body.mediaType,
      status: { in: OPEN_STATUSES },
    },
    select: { id: true, guestId: true },
  });

  if (existing) {
    return fail('alreadyRequested', 'An open request for this title already exists.', 409, {
      requestId: existing.id,
      mine: existing.guestId === guest.id,
      // the client may offer "Notify me when it's ready" (POST /api/follow); never auto-followed
      canFollow: existing.guestId !== guest.id,
    });
  }

  // 4. Create request
  const newRequest = await prisma.request.create({
    data: {
      guestId: guest.id,
      tmdbId: body.tmdbId,
      mediaType: body.mediaType,
      title: body.title,
      posterPath: body.posterPath,
      backdropPath: body.backdropPath,
      overview: body.overview,
      releaseDate: body.releaseDate,
      rating: body.rating,
      guestNote: body.guestNote,
      status: 'PENDING_ADMIN',
    },
  });

  // 5. Event log
  await prisma.eventLog.create({
    data: {
      type: 'request.created',
      payload: JSON.stringify({ requestId: newRequest.id, ip, guestName: guest.name }),
    },
  });

  // 6. Notify admin via Telegram (fire and forget)
  notifyNewRequest({
    requestId: newRequest.id,
    guestName: guest.name,
    guestEmail: guest.email,
    title: body.title,
    mediaType: body.mediaType,
    year: getYear(body.releaseDate),
    posterPath: body.posterPath,
    overview: body.overview,
    guestNote: body.guestNote,
  }).catch((err) => console.error('[Telegram notify failed]', err));

  return NextResponse.json({
    success: true,
    requestId: newRequest.id,
    guestId: guest.id,
    message: 'Request sent. The admin will review it and you will get a ping when it changes.',
  });
}
