/**
 * GET /api/announcements/active?lang=en|id[&all=1]
 * Announcements that are published, inside their window and meant for this visitor (signed in or not), minus the ones
 * this browser dismissed (cookie `surflix_ann_dismissed`; `all=1` ignores it). Varies by session, cookie and clock, so
 * it is never cached. Text is already in `lang` (ID falls back to EN per field). Order: updatedAt desc, id desc.
 */
import { NextRequest, NextResponse } from 'next/server';
import { langOf } from '@/lib/announcements';
import { getActiveAnnouncements } from '@/lib/announcements-active';
import { DISMISS_COOKIE, parseDismissed } from '@/lib/announcement-dismissal';
import { getViewer } from '@/lib/viewer-session';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store', Vary: 'Cookie' };
  try {
    const lang = langOf(req.nextUrl.searchParams.get('lang'), langOf(req.cookies.get('surflix_lang')?.value));
    const all = req.nextUrl.searchParams.get('all') === '1';
    const raw = req.cookies.get(DISMISS_COOKIE)?.value ?? '';
    let dismissed: string[] = [];
    try { dismissed = all ? [] : parseDismissed(decodeURIComponent(raw)); } catch {}
    const { items } = await getActiveAnnouncements({ lang, signedIn: !!(await getViewer()), dismissed });
    return NextResponse.json({ items }, { headers });
  } catch {
    // an announcement glitch must never break a page: the client just shows nothing
    return NextResponse.json({ items: [] }, { headers });
  }
}
