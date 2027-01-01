/**
 * Server: the announcement data a guest layout passes to its shell (components/announcements/announcements-host.tsx).
 * ONE_DOMAIN only, and null when nothing is active, so both the flag-off markup and the markup with no announcement
 * stay exactly as they were. Language: the same pick as the server-rendered pages (cookie, then Accept-Language).
 * Never throws.
 */
import { cookies } from 'next/headers';
import { oneDomain, landingCinema } from './nav-flag';
import { getServerLang } from './lang-server';
import { getViewer } from './viewer-session';
import { getActiveAnnouncements } from './announcements-active';
import { DISMISS_COOKIE, parseDismissed } from './announcement-dismissal';
import type { AnnouncementData } from '@/components/announcements/announcements-host';

export async function getAnnouncementData(): Promise<AnnouncementData | null> {
  try {
    if (!(await oneDomain())) return null;
    const jar = await cookies();
    const lang = await getServerLang();
    const { banner, modal } = await getActiveAnnouncements({
      lang,
      signedIn: !!(await getViewer()),
      dismissed: parseDismissed(decodeURIComponent(jar.get(DISMISS_COOKIE)?.value ?? '')),
    });
    if (!banner && !modal) return null;
    return { lang, banner, modal, cine: await landingCinema() };
  } catch {
    return null;
  }
}
