/**
 * Server helper for the active announcements, shared by GET /api/announcements/active and the layout (so a banner
 * is in the server HTML: no flash, no layout shift).
 *
 * Order is fixed: updatedAt desc, then id desc. The UI shows ONE banner and ONE modal: the first of each format.
 */
import { cookies } from 'next/headers';
import { prisma } from './db';
import { getViewer } from './viewer-session';
import { DISMISS_COOKIE, parseDismissed } from './announcement-dismissal';
import { announcementKey, langOf, toPublic, type Lang, type PublicAnnouncement } from './announcements';

const FETCH = 20;
export const MAX_ITEMS = 5;

export interface ActiveAnnouncements {
  items: PublicAnnouncement[];
  /** first banner / first modal of `items`: what the UI renders */
  banner: PublicAnnouncement | null;
  modal: PublicAnnouncement | null;
}

export async function getActiveAnnouncements(opts: { lang: Lang; signedIn: boolean; dismissed?: string[]; now?: Date }): Promise<ActiveAnnouncements> {
  const now = opts.now ?? new Date();
  const rows = await prisma.announcement.findMany({
    where: {
      status: 'published',
      AND: [
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        { audience: { in: ['everyone', opts.signedIn ? 'signed_in' : 'signed_out'] } },
      ],
    },
    orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
    take: FETCH,
  });
  const gone = new Set(opts.dismissed ?? []);
  const items = rows.filter((r) => !gone.has(announcementKey(r))).slice(0, MAX_ITEMS).map((r) => toPublic(r, opts.lang));
  return { items, banner: items.find((i) => i.format === 'banner') ?? null, modal: items.find((i) => i.format === 'modal') ?? null };
}

/** For server components (layouts): reads the language, dismissal and viewer cookies itself. Never throws. */
export async function getActiveAnnouncementsForRequest(): Promise<ActiveAnnouncements> {
  try {
    const jar = await cookies();
    return await getActiveAnnouncements({
      lang: langOf(jar.get('surflix_lang')?.value),
      signedIn: !!(await getViewer()),
      dismissed: parseDismissed(decodeURIComponent(jar.get(DISMISS_COOKIE)?.value ?? '')),
    });
  } catch {
    return { items: [], banner: null, modal: null };
  }
}
