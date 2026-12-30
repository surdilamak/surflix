/**
 * Notification inbox + shared status-change delivery.
 *
 * One place that writes inbox items (Notification table) and sends the matching Web Push, so every
 * path (admin approve/reject, Telegram, Jellyseerr webhook, library-sync reconcile) behaves the same.
 * Delivery is idempotent through Notification.dedupeKey (unique).
 */

import { prisma } from './db';
import { resolveCanonicalGuestId, sweepMergedGuestRows } from './guest';
import { sendPushToGuest } from './push';
import { myRequestsLink } from './server-links';
import { buildInboxText, notificationTypeForStatus, type NotificationType } from './notif-messages';

/** Requests that were approved and are on their way (can still become AVAILABLE). */
export const ACTIVE_STATUSES = ['APPROVED', 'ON_SCHEDULE', 'PROCESSING', 'PARTIALLY_AVAILABLE'];
/** Every status that still counts as "open" for a title (waiting for review or on its way). */
export const OPEN_STATUSES = ['PENDING_ADMIN', ...ACTIVE_STATUSES];
/** Statuses that block a new request for the same title (same as POST /api/request): open minus PARTIALLY_AVAILABLE. */
export const DUPLICATE_BLOCK_STATUSES = OPEN_STATUSES.filter((s) => s !== 'PARTIALLY_AVAILABLE');

interface Media {
  tmdbId: number;
  mediaType: string;
  title: string;
  posterPath?: string | null;
}

/**
 * Link target: `/?open=<movie|tv>:<tmdbId>` for items about a title, `/requests` for other own-request updates.
 * Stored as `/?open=` on purpose: with ONE_DOMAIN on the middleware sends it to `/title/...` in one hop,
 * and after a rollback (flag off, /title 404s) the same stored link still opens the quick-look.
 */
const TITLE_LINK_TYPES: NotificationType[] = ['request_available', 'request_partial', 'follow_available', 'follow_cancelled'];
function urlFor(type: NotificationType, m: Media): string {
  return TITLE_LINK_TYPES.includes(type) ? `/?open=${m.mediaType}:${m.tmdbId}` : myRequestsLink();
}

/**
 * Create one inbox item and push it. Returns false when the dedupeKey already exists (nothing sent).
 * Never throws: a notification problem must not break a status change.
 */
export async function notifyGuest(
  guestId: string,
  type: NotificationType,
  media: Media,
  opts: { dedupeKey?: string; note?: string | null } = {}
): Promise<boolean> {
  try {
    const gid = (await resolveCanonicalGuestId(guestId)) ?? guestId;
    const url = urlFor(type, media);
    // Check first so the normal duplicate does not make Prisma log a P2002 as an error; the catch below
    // still covers the real race between two concurrent callers.
    if (opts.dedupeKey) {
      const exists = await prisma.notification.findUnique({ where: { dedupeKey: opts.dedupeKey }, select: { id: true } });
      if (exists) return false;
    }
    try {
      await prisma.notification.create({
        data: {
          guestId: gid,
          type,
          tmdbId: media.tmdbId,
          mediaType: media.mediaType,
          title: media.title,
          posterPath: media.posterPath ?? null,
          note: opts.note ?? null,
          url,
          dedupeKey: opts.dedupeKey ?? null,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002') return false; // already delivered
      throw err;
    }
    const payload = buildInboxText({
      type,
      title: media.title,
      note: opts.note,
      url,
      tag: `${type}-${media.mediaType}-${media.tmdbId}`,
    });
    // Fire and forget: the inbox row is already written; a slow push endpoint must not delay the caller
    void sendPushToGuest(gid, payload).catch((e) => console.warn('[Notify] push failed:', (e as Error).message));
    return true;
  } catch (err) {
    console.warn('[Notify] failed:', (err as Error).message);
    return false;
  }
}

/** Notify the requester about a status change of one of their requests (inbox + push). */
export async function notifyRequestStatus(
  r: { id: string; guestId: string; tmdbId: number; mediaType: string; title: string; posterPath?: string | null },
  status: string,
  note?: string | null
): Promise<void> {
  const type = notificationTypeForStatus(status);
  if (!type) return;
  await notifyGuest(r.guestId, type, r, { dedupeKey: `req:${r.id}:${status}`, note });
  if (status === 'REJECTED' || status === 'FAILED') await cancelFollowers(r);
}

/**
 * A request ended REJECTED/FAILED: if no other open request remains for the title, tell each follower once
 * ("not coming for now") and close their follow (notifiedAt). Idempotent via TitleFollow.notifiedAt + dedupeKey.
 */
export async function cancelFollowers(r: { id: string; guestId: string; tmdbId: number; mediaType: string; title: string; posterPath?: string | null }) {
  try {
    const stillOpen = await prisma.request.count({
      where: { tmdbId: r.tmdbId, mediaType: r.mediaType, status: { in: OPEN_STATUSES }, id: { not: r.id } },
    });
    if (stillOpen > 0) return;
    const requesterId = (await resolveCanonicalGuestId(r.guestId)) ?? r.guestId;
    const follows = await prisma.titleFollow.findMany({ where: { tmdbId: r.tmdbId, mediaType: r.mediaType, notifiedAt: null } });
    for (const f of follows) {
      const claim = await prisma.titleFollow.updateMany({ where: { id: f.id, notifiedAt: null }, data: { notifiedAt: new Date() } });
      if (claim.count !== 1) continue;
      const gid = (await resolveCanonicalGuestId(f.guestId)) ?? f.guestId;
      if (gid === requesterId) continue; // the requester already got request_rejected / request_failed
      await notifyGuest(
        f.guestId,
        'follow_cancelled',
        { tmdbId: f.tmdbId, mediaType: f.mediaType, title: f.title || r.title, posterPath: f.posterPath ?? r.posterPath },
        { dedupeKey: `follow:${f.id}:CANCELLED` }
      );
    }
  } catch (err) {
    console.warn('[Notify] cancelFollowers failed:', (err as Error).message);
  }
}

/**
 * The single place that turns requests AVAILABLE. Used by the Jellyseerr webhook and the library-sync
 * reconcile. The status flip is an atomic updateMany guarded by the active statuses, so only the caller
 * that actually changes the row notifies (a second run or a late webhook finds nothing to change).
 * Followers are notified once per title (TitleFollow.notifiedAt), the requester is never notified twice.
 * Returns the ids of requests this call flipped.
 *
 * Accepted risk: the status flip and the inbox write are separate steps. If the process dies between
 * them, that notification is lost (no retry). Acceptable at this scale; revisit if it ever shows up.
 */
export async function markAvailable(
  where: { tmdbId: number; mediaType: string },
  opts: { requestIds?: string[] } = {}
): Promise<string[]> {
  const candidates = await prisma.request.findMany({
    where: {
      ...where,
      status: { in: ACTIVE_STATUSES },
      ...(opts.requestIds ? { id: { in: opts.requestIds } } : {}),
    },
    select: { id: true, guestId: true, tmdbId: true, mediaType: true, title: true, posterPath: true },
  });

  const flipped: typeof candidates = [];
  for (const r of candidates) {
    const res = await prisma.request.updateMany({
      where: { id: r.id, status: { in: ACTIVE_STATUSES } },
      data: { status: 'AVAILABLE', availableAt: new Date() },
    });
    if (res.count === 1) flipped.push(r);
  }

  const notified = new Set<string>();
  for (const r of flipped) {
    const gid = (await resolveCanonicalGuestId(r.guestId)) ?? r.guestId;
    notified.add(gid);
    await notifyRequestStatus(r, 'AVAILABLE');
  }

  // Followers: only when this call made the title available (or it already was and some follow is pending)
  if (flipped.length > 0) {
    const media = flipped[0];
    const follows = await prisma.titleFollow.findMany({ where: { ...where, notifiedAt: null } });
    for (const f of follows) {
      const claim = await prisma.titleFollow.updateMany({
        where: { id: f.id, notifiedAt: null },
        data: { notifiedAt: new Date() },
      });
      if (claim.count !== 1) continue;
      const gid = (await resolveCanonicalGuestId(f.guestId)) ?? f.guestId;
      if (notified.has(gid)) continue; // the requester already got "ready"
      notified.add(gid);
      await notifyGuest(
        f.guestId,
        'follow_available',
        { tmdbId: f.tmdbId, mediaType: f.mediaType, title: f.title || media.title, posterPath: f.posterPath ?? media.posterPath },
        { dedupeKey: `follow:${f.id}:AVAILABLE` }
      );
    }
  }
  return flipped.map((r) => r.id);
}

/**
 * Followers of a title that became available without any Surflix request flipping (it was busy in Jellyseerr
 * only: asked there directly, or monitored by Radarr/Sonarr). Same claim (TitleFollow.notifiedAt) and dedupe key
 * as markAvailable, so a follower is never notified twice. If sending fails, the claim is rolled back (retried on
 * the next sync/webhook). A follower who also requested the title and already
 * got its "ready" notification is skipped. Returns how many followers were notified. Never throws.
 */
export async function notifyOrphanFollowers(
  where: { tmdbId: number; mediaType: string },
  fallback: { title?: string | null; posterPath?: string | null } = {}
): Promise<number> {
  try {
    const follows = await prisma.titleFollow.findMany({ where: { ...where, notifiedAt: null } });
    if (follows.length === 0) return 0;
    const ready = await prisma.request.findMany({ where: { ...where, status: 'AVAILABLE' }, select: { guestId: true } });
    const gotReady = new Set<string>();
    for (const r of ready) gotReady.add((await resolveCanonicalGuestId(r.guestId)) ?? r.guestId);
    let sent = 0;
    for (const f of follows) {
      const claim = await prisma.titleFollow.updateMany({ where: { id: f.id, notifiedAt: null }, data: { notifiedAt: new Date() } });
      if (claim.count !== 1) continue;
      const gid = (await resolveCanonicalGuestId(f.guestId)) ?? f.guestId;
      if (gotReady.has(gid)) continue;
      const ok = await notifyGuest(
        f.guestId,
        'follow_available',
        { tmdbId: f.tmdbId, mediaType: f.mediaType, title: f.title || fallback.title || 'A title you follow', posterPath: f.posterPath ?? fallback.posterPath ?? null },
        { dedupeKey: `follow:${f.id}:AVAILABLE` }
      );
      if (ok) {
        sent++;
        continue;
      }
      // notifyGuest returns false for "already delivered" (dedupe row exists) and for a real failure. Only the
      // failure may be retried, so give the claim back when no notification row exists for this follow.
      const delivered = await prisma.notification
        .findUnique({ where: { dedupeKey: `follow:${f.id}:AVAILABLE` }, select: { id: true } })
        .catch(() => null);
      if (!delivered) await prisma.titleFollow.updateMany({ where: { id: f.id }, data: { notifiedAt: null } }).catch(() => {});
    }
    return sent;
  } catch (err) {
    console.warn('[Notify] notifyOrphanFollowers failed:', (err as Error).message);
    return 0;
  }
}

/**
 * After a library sync: active requests whose title is now in LibraryTitle become AVAILABLE.
 * Movies only (decided 2026-12-28). TV is left to the Jellyseerr webhook: the Request table does not store
 * which seasons were asked for, a series appears in Jellyfin with its first episode, and a new season of a
 * series already in the library would otherwise flip to AVAILABLE too early.
 */
export async function reconcileAvailableFromLibrary(): Promise<{ checked: number; updated: number }> {
  const active = await prisma.request.findMany({
    where: { status: { in: ACTIVE_STATUSES }, mediaType: 'movie' },
    select: { id: true, tmdbId: true, mediaType: true },
  });
  if (active.length === 0) {
    await reconcileOrphanFollowers();
    return { checked: 0, updated: 0 };
  }
  const lib = await prisma.libraryTitle.findMany({
    where: { tmdbId: { in: [...new Set(active.map((a) => a.tmdbId))] } },
    select: { tmdbId: true, mediaType: true },
  });
  const inLib = new Set(lib.map((l) => `${l.mediaType}:${l.tmdbId}`));

  let updated = 0;
  const groups = new Map<string, { tmdbId: number; mediaType: string; ids: string[] }>();
  for (const a of active) {
    if (!inLib.has(`${a.mediaType}:${a.tmdbId}`)) continue;
    const k = `${a.mediaType}:${a.tmdbId}`;
    const g = groups.get(k) ?? { tmdbId: a.tmdbId, mediaType: a.mediaType, ids: [] };
    g.ids.push(a.id);
    groups.set(k, g);
  }
  for (const g of groups.values()) {
    const done = await markAvailable({ tmdbId: g.tmdbId, mediaType: g.mediaType }, { requestIds: g.ids });
    updated += done.length;
  }
  if (updated > 0) {
    await prisma.eventLog.create({ data: { type: 'library.reconcile', payload: JSON.stringify({ checked: active.length, updated }) } });
  }
  await reconcileOrphanFollowers();
  return { checked: active.length, updated };
}

/** Movies that are now in the library and still have un-notified followers (no Surflix request was involved). */
async function reconcileOrphanFollowers(): Promise<void> {
  try {
    const pending = await prisma.titleFollow.findMany({
      where: { mediaType: 'movie', notifiedAt: null },
      select: { tmdbId: true },
      distinct: ['tmdbId'],
    });
    if (pending.length === 0) return;
    const lib = await prisma.libraryTitle.findMany({
      where: { mediaType: 'movie', tmdbId: { in: pending.map((p) => p.tmdbId) } },
      select: { tmdbId: true },
    });
    for (const l of lib) await notifyOrphanFollowers({ tmdbId: l.tmdbId, mediaType: 'movie' });
  } catch (err) {
    console.warn('[Notify] reconcileOrphanFollowers failed:', (err as Error).message);
  }
}

// ── Retention + housekeeping ─────────────────────────────────────────────────────────────
export const READ_RETENTION_DAYS = 90;
export const UNREAD_RETENTION_DAYS = 180;
const DAY_MS = 86_400_000;

/** Delete read notifications older than 90 days and unread ones older than 180 days (read: 90 days after readAt; unread: 180 days after createdAt). */
export async function purgeOldNotifications(now: Date = new Date()): Promise<{ read: number; unread: number }> {
  const readCutoff = new Date(now.getTime() - READ_RETENTION_DAYS * DAY_MS);
  const unreadCutoff = new Date(now.getTime() - UNREAD_RETENTION_DAYS * DAY_MS);
  const read = await prisma.notification.deleteMany({ where: { readAt: { lt: readCutoff } } });
  const unread = await prisma.notification.deleteMany({ where: { readAt: null, createdAt: { lt: unreadCutoff } } });
  return { read: read.count, unread: unread.count };
}

let lastHousekeeping = 0;
let running: Promise<void> | null = null;

/**
 * Cheap, at most once a day per server process: sweep rows of merged guests, then purge old notifications.
 * Never throws; called from GET /api/notifications (fire and forget) and at the end of library sync (force).
 * Only one run at a time per process: a second caller reuses the run in flight.
 */
export function runNotificationHousekeeping(force = false): Promise<void> {
  if (running) return running;
  const now = Date.now();
  if (!force && now - lastHousekeeping < DAY_MS) return Promise.resolve();
  lastHousekeeping = now;
  running = (async () => {
    try {
      await sweepMergedGuestRows();
    } catch (err) {
      console.warn('[Notifications] merged-guest sweep failed:', (err as Error).message);
    }
    try {
      await purgeOldNotifications();
    } catch (err) {
      console.warn('[Notifications] purge failed:', (err as Error).message);
    }
  })().finally(() => {
    running = null;
  });
  return running;
}
