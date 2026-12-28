/**
 * GET /api/notifications?cursor=<id>&limit=20
 *
 * The signed-in guest's inbox, newest first, cursor-paginated. `unread` is the total unread count.
 * `heading` / `body` are already in the guest's language (Guest.lang, default 'id'); the raw fields are
 * included so the client can also render its own text from `type`.
 */
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/db';
import { getViewer } from '@/lib/viewer-session';
import { findGuestForViewer } from '@/lib/viewer-guest';
import { runNotificationHousekeeping } from '@/lib/notifications';
import { buildInboxText, pickNotifLang, type NotificationType } from '@/lib/notif-messages';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: 'Sign in required.', code: 'needsLogin' }, { status: 401 });

  void runNotificationHousekeeping(); // at most once a day per process, never blocks or throws

  const cursor = req.nextUrl.searchParams.get('cursor') || undefined;
  const limit = Math.min(Math.max(Number(req.nextUrl.searchParams.get('limit')) || 20, 1), 50);

  // Read-only lookup: polling must not write to the DB or create a guest. No guest yet -> empty inbox.
  const guest = await findGuestForViewer(viewer);
  if (!guest) return NextResponse.json({ items: [], unread: 0, nextCursor: null });
  const lang = guest.lang === 'en' ? 'en' : 'id';

  const [rows, unread] = await Promise.all([
    prisma.notification.findMany({
      where: { guestId: guest.id },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    }),
    prisma.notification.count({ where: { guestId: guest.id, readAt: null } }),
  ]);
  const page = rows.slice(0, limit);

  const items = page.map((n) => {
    const text = pickNotifLang(
      buildInboxText({ type: n.type as NotificationType, title: n.title, note: n.note, url: n.url, tag: n.type }),
      lang
    );
    return {
      id: n.id,
      type: n.type,
      title: n.title,
      mediaType: n.mediaType,
      tmdbId: n.tmdbId,
      posterPath: n.posterPath,
      note: n.note,
      url: n.url,
      heading: text.title,
      body: text.body,
      createdAt: n.createdAt,
      readAt: n.readAt,
    };
  });
  return NextResponse.json({ items, unread, nextCursor: rows.length > limit ? page[page.length - 1].id : null });
}
