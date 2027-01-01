/** GET /api/og/site[?lang=id] → the 1200x630 link-preview card for surflix.my.id (dark, film still, hero copy). */
import { NextRequest } from 'next/server';
import { siteCard } from '@/lib/og';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return siteCard(req.nextUrl.searchParams.get('lang') === 'id' ? 'id' : 'en');
}
