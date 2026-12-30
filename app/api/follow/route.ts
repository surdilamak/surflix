/**
 * POST   /api/follow   { tmdbId, mediaType, title, posterPath? }  -> follow a title ("Notify me when it's ready")
 * DELETE /api/follow   { tmdbId, mediaType }                      -> unfollow
 *
 * Signed-in Surflix accounts only (401 { code: 'needsLogin' }). Followers get the same "ready" notification
 * as the requester. The stored title and poster never come from the body: they are the open request's, else the
 * LibraryTitle/Request row's, else Jellyseerr's, else a fixed placeholder (the body title is only validated, then ignored). Following needs an open request on the title, or a Jellyseerr status of pending/processing (otherwise 409 notOpen; if the title is
 * already in the library, 409 alreadyAvailable). Idempotent: following twice is fine.
 */
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { prisma } from '@/lib/db';
import { getViewer } from '@/lib/viewer-session';
import { guestForViewer } from '@/lib/viewer-guest';
import { OPEN_STATUSES } from '@/lib/notifications';
import { resolveCanonicalGuestId } from '@/lib/guest';
import { jellyseerr, JELLYSEERR_STATUS } from '@/lib/jellyseerr';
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
    select: { id: true, title: true },
  });
  if (inLibrary) return fail('alreadyAvailable', 'Title is already available.', 409);

  const open = await prisma.request.findFirst({
    where: { tmdbId: body.tmdbId, mediaType: body.mediaType, status: { in: OPEN_STATUSES } },
    select: { id: true, title: true, posterPath: true },
    orderBy: { requestedAt: 'desc' },
  });
  // No open Surflix request: still followable while Jellyseerr says it is pending/processing (asked there
  // directly, or monitored by Radarr/Sonarr). The ping is delivered by notifyOrphanFollowers.
  // never the client's text: a Request row for this id (any status) is the local fallback, else a placeholder
  const PLACEHOLDER = 'A title you follow';
  const known = open ? null : await prisma.request.findFirst({
    where: { tmdbId: body.tmdbId, mediaType: body.mediaType },
    select: { title: true, posterPath: true },
    orderBy: { requestedAt: 'desc' },
  });
  let target: { title: string; posterPath: string | null } | null = open ? { title: open.title, posterPath: open.posterPath ?? null } : null;
  if (!target) {
    try {
      const d = await jellyseerr.getMediaDetail(body.mediaType, body.tmdbId);
      const st = d?.mediaInfo?.status;
      if (st === JELLYSEERR_STATUS.PENDING || st === JELLYSEERR_STATUS.PROCESSING) {
        target = { title: d.title || d.name || known?.title || PLACEHOLDER, posterPath: d.posterPath ?? known?.posterPath ?? null };
      }
    } catch (err) {
      console.warn('[follow] Jellyseerr status check failed:', (err as Error).message);
    }
  }
  if (!target) return fail('notOpen', 'This title has no open request to follow.', 409);

  const guest = await guestForViewer(viewer, undefined, langOf(req));
  const key = { guestId_tmdbId_mediaType: { guestId: guest.id, tmdbId: body.tmdbId, mediaType: body.mediaType } };
  await prisma.titleFollow.upsert({
    where: key,
    create: { guestId: guest.id, tmdbId: body.tmdbId, mediaType: body.mediaType, title: target.title, posterPath: target.posterPath },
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

type FollowState = 'requested' | 'approved' | 'downloading' | 'partly' | 'ready' | 'closed';

const STATE_BY_STATUS: Record<string, FollowState> = {
  PENDING_ADMIN: 'requested',
  APPROVED: 'approved',
  ON_SCHEDULE: 'approved',
  PROCESSING: 'downloading',
  PARTIALLY_AVAILABLE: 'partly',
};

/**
 * GET /api/follow: the signed-in viewer's followed titles, newest first, each with a derived `state`:
 * in the library -> ready; else the newest open request decides; else closed. Read-only (creates no Guest).
 */
export async function GET() {
  const viewer = await getViewer();
  if (!viewer) return fail('needsLogin', 'Sign in with a Surflix account.', 401);

  try {
    const linked = await prisma.guest.findUnique({ where: { jellyfinUserId: viewer.userId }, select: { id: true } });
    const guestId = linked ? ((await resolveCanonicalGuestId(linked.id)) ?? linked.id) : null;
    if (!guestId) return NextResponse.json({ items: [] }, { headers: { 'Cache-Control': 'private, no-store' } });

    const follows = await prisma.titleFollow.findMany({ where: { guestId }, orderBy: { createdAt: 'desc' }, take: 100 });
    if (!follows.length) return NextResponse.json({ items: [] }, { headers: { 'Cache-Control': 'private, no-store' } });

    const ids = Array.from(new Set(follows.map((f) => f.tmdbId)));
    const [lib, open] = await Promise.all([
      prisma.libraryTitle.findMany({ where: { tmdbId: { in: ids } }, select: { tmdbId: true, mediaType: true, jellyfinId: true } }),
      prisma.request.findMany({
        where: { tmdbId: { in: ids }, status: { in: OPEN_STATUSES } },
        orderBy: { requestedAt: 'desc' },
        select: { tmdbId: true, mediaType: true, status: true },
      }),
    ]);
    const inLibrary = new Map(lib.map((l) => [`${l.mediaType}:${l.tmdbId}`, l.jellyfinId]));
    const newestOpen = new Map<string, string>();
    for (const r of open) {
      const key = `${r.mediaType}:${r.tmdbId}`;
      if (!newestOpen.has(key)) newestOpen.set(key, r.status); // rows are newest first
    }

    const items = follows.map((f) => {
      const key = `${f.mediaType}:${f.tmdbId}`;
      const state: FollowState = inLibrary.has(key) ? 'ready' : (STATE_BY_STATUS[newestOpen.get(key) ?? ''] ?? 'closed');
      return {
        tmdbId: f.tmdbId,
        mediaType: f.mediaType,
        title: f.title,
        posterPath: f.posterPath,
        followedAt: f.createdAt,
        notifiedAt: f.notifiedAt,
        state,
        jellyfinId: inLibrary.get(key) ?? null,
      };
    });
    return NextResponse.json({ items }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (err) {
    console.error('[follow] list failed:', (err as Error).message);
    return NextResponse.json({ error: 'Could not load followed titles.', code: 'db' }, { status: 500 });
  }
}
