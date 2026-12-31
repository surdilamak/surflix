/**
 * GET /api/watch?item=<jellyfin id>&back=/title/movie/603   -> Play: sign in to Jellyfin web and start the title
 * GET /api/watch?to=home                                    -> Watch: Jellyfin home, signed in
 *
 * Always answers 303. With PLAY_HANDOFF on and a signed-in viewer it goes to the Surflix plugin's handoff page on
 * the Jellyfin host (token in the URL FRAGMENT, so no server or proxy log ever sees it) and sets the nonce cookie
 * that binds the token to this browser. In every other case it goes where the link went before this feature:
 * the Jellyfin details page (item) or the Jellyfin home. No cookie is set then.
 * See .geeky/slices/sso-direct-play/PLAN.md §3 and §4.
 */

import { NextRequest } from 'next/server';
import { getServerId, watchUrl } from '@/lib/jellyfin';
import { getViewer } from '@/lib/viewer-session';
import { safeNext } from '@/lib/safe-next';
import { hostKind } from '@/lib/site-paths';
import { HANDOFF_COOKIE, HANDOFF_COOKIE_MAX_AGE_S, PLAY_COOKIE, handoffTarget, mintHandoff } from '@/lib/handoff-token';

export const dynamic = 'force-dynamic';

const ITEM_RE = /^[0-9a-f]{32}$/;
const USER_RE = /^[0-9a-f]{32}$/;

function redirect(location: string, cookie?: string): Response {
  const h = new Headers({ Location: location, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' });
  if (cookie) h.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers: h });
}

/** Known Surflix origin for returnTo. Never the raw Host header. */
function surflixOrigin(req: NextRequest): string {
  const host = req.headers.get('x-forwarded-host') || req.headers.get('host') || '';
  const kind = hostKind(host);
  if (kind === 'request') return 'https://request.surflix.my.id';
  if (kind === 'reference') return 'https://reference.surflix.my.id';
  return 'https://surflix.my.id';
}

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const to = sp.get('to');
  const item = (sp.get('item') || '').toLowerCase();
  const home = to === 'home';
  const plainBase = (process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '').replace(/\/+$/, '');

  // Today's behaviour, used for every non-happy path.
  const fallback = async (): Promise<Response> => {
    if (!home && ITEM_RE.test(item)) return redirect(watchUrl(item, plainBase, await getServerId()));
    return redirect(`${plainBase}/` || '/');
  };

  try {
    if (!home && !ITEM_RE.test(item)) return await fallback();
    // flag (cookie surflix_play, then env PLAY_HANDOFF), secret and an https Jellyfin URL under the cookie domain
    const target = handoffTarget(req.cookies.get(PLAY_COOKIE)?.value);
    if (!target) return await fallback();
    const secret = process.env.SSO_SHARED_SECRET!;
    const viewer = await getViewer();
    const userId = viewer?.userId?.toLowerCase();
    if (!userId || !USER_RE.test(userId)) return await fallback();

    const rawBack = sp.get('back');
    const back = rawBack === null || rawBack === '' ? '/' : safeNext(rawBack);
    if (!back) return await fallback();

    const { token, nonce } = mintHandoff({
      secret,
      userId,
      itemId: home ? '' : item,
      returnTo: `${surflixOrigin(req)}${back}`,
    });
    const cookie = [
      `${HANDOFF_COOKIE}=${nonce}`,
      `Domain=${target.cookieDomain}`,
      'Path=/SurflixSso',
      'HttpOnly',
      'Secure',
      'SameSite=Lax',
      `Max-Age=${HANDOFF_COOKIE_MAX_AGE_S}`,
    ].join('; ');
    return redirect(`${target.base}/SurflixSso/Handoff#t=${token}`, cookie);
  } catch {
    return await fallback();
  }
}
