/**
 * POST   /api/follow   { tmdbId, mediaType, title, posterPath? }  -> follow a title ("Notify me when it's ready")
 * DELETE /api/follow   { tmdbId, mediaType }                      -> unfollow
 *
 * Signed-in Surflix accounts only (401 { code: 'needsLogin' }). Followers get the same "ready" notification
 * as the requester. Title and poster are taken from the open request, not from the body. Following needs an open request on the title (otherwise 409 notOpen; if the title is
 * already in the library, 409 alreadyAvailable). Idempotent: following twice is fine.
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { getViewer } from '@/lib/viewer-session';
import { guestForViewer } from '@/lib/viewer-guest';
import { OPEN_STATUSES } from '@/lib/notifications';
import { checkRateLimit, getClientIp } from '@/lib/rate-limit';

type Code = 'needsLogin' | 'invalid' | 'notOpen' | 'alreadyAvailable' | 'rateLimited';

function fail(code: Code, error: string, status: number) {
  return NextResponse.json({ error, code }, { status });
}

const followSchema = z.object({
  tmdbId: z.number().int().positive(),
  mediaType: z.enum(['movie', 'tv']),
  title: z.string().min(1).max(300),
  posterPath: z.string().max(200).optional().nullable(),
});
const unfollowSchema = followSchema.pick({ tmdbId: true, mediaType: true });

function langOf(req: NextRequest) {
  const c = req.cookies.get('surflix_lang')?.value;
  return c === 'en' || c === 'id' ? c : undefined;
}

export async function POST(req: NextRequest) {
  const limit = await checkRateLimit({ ipAddress: getClientIp(req.headers), endpoint: 'follow' });
  if (!limit.allowed) return fail('rateLimited', 'Too many requests, try again later.', 429);

  const viewer = await getViewer();
  if (!viewer) return fail('needsLogin', 'Sign in with a Surflix account to follow a title.', 401);

  let body;
  try {
    body = followSchema.parse(await req.json());
  } catch {
    return fail('invalid', 'Invalid request body.', 400);
  }

  const inLibrary = await prisma.libraryTitle.findUnique({
    where: { tmdbId_mediaType: { tmdbId: body.tmdbId, mediaType: body.mediaType } },
    select: { id: true },
  });
  if (inLibrary) return fail('alreadyAvailable', 'Title is already available.', 409);

  const open = await prisma.request.findFirst({
    where: { tmdbId: body.tmdbId, mediaType: body.mediaType, status: { in: OPEN_STATUSES } },
    select: { id: true, title: true, posterPath: true },
    orderBy: { requestedAt: 'desc' },
  });
  if (!open) return fail('notOpen', 'This title has no open request to follow.', 409);

  const guest = await guestForViewer(viewer, undefined, langOf(req));
  const key = { guestId_tmdbId_mediaType: { guestId: guest.id, tmdbId: body.tmdbId, mediaType: body.mediaType } };
  await prisma.titleFollow.upsert({
    where: key,
    create: { guestId: guest.id, tmdbId: body.tmdbId, mediaType: body.mediaType, title: open.title, posterPath: open.posterPath ?? null },
    update: { notifiedAt: null }, // re-following after a cancelled follow re-arms it
  });
  return NextResponse.json({ success: true, following: true });
}

export async function DELETE(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return fail('needsLogin', 'Sign in with a Surflix account.', 401);

  let body;
  try {
    body = unfollowSchema.parse(await req.json());
  } catch {
    return fail('invalid', 'Invalid request body.', 400);
  }
  const guest = await guestForViewer(viewer, undefined, langOf(req));
  await prisma.titleFollow.deleteMany({ where: { guestId: guest.id, tmdbId: body.tmdbId, mediaType: body.mediaType } });
  return NextResponse.json({ success: true, following: false });
}
