/**
 * GET /api/me/summary
 *
 * Request counts for the signed-in viewer, for the account menu: `{ open, ready, unseenReady }`.
 * The UI shows a dot on the Account tab / avatar only when `unseenReady > 0`; `open` is the "n open" line inside the
 * menu. No list, no writes. Signed out: 401 `{ error, code: 'needsLogin' }`.
 */
import { NextResponse } from 'next/server';
import { getViewer } from '@/lib/viewer-session';
import { findGuestForViewer } from '@/lib/viewer-guest';
import { summaryFor } from '@/lib/ready-seen';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function GET() {
  const viewer = await getViewer().catch(() => null);
  if (!viewer) {
    return NextResponse.json({ error: 'Sign in to see your requests.', code: 'needsLogin' }, { status: 401, headers: NO_STORE });
  }
  try {
    const guest = await findGuestForViewer(viewer);
    const summary = guest ? await summaryFor(guest.id) : { open: 0, ready: 0, unseenReady: 0 };
    return NextResponse.json(summary, { headers: NO_STORE });
  } catch (err: any) {
    console.error('[me/summary] failed:', err.message);
    return NextResponse.json({ error: 'Could not load the summary', code: 'server' }, { status: 500, headers: NO_STORE });
  }
}
