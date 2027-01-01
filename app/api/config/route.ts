/**
 * GET /api/config
 *
 * Public runtime config. force-dynamic so Next.js evaluates env on every request.
 * (Default behavior caches at build time, which leaves env empty.)
 */

import { NextResponse } from 'next/server';
import { getServerId } from '@/lib/jellyfin';
import { defaultLang } from '@/lib/lang-server';
import { handoffTarget } from '@/lib/handoff-token';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  return NextResponse.json({
    jellyfinUrl: process.env.NEXT_PUBLIC_JELLYFIN_URL || process.env.JELLYFIN_URL || '',
    jellyfinServerId: await getServerId(),
    appName: process.env.NEXT_PUBLIC_APP_NAME || 'Surflix',
    appUrl: process.env.NEXT_PUBLIC_APP_URL || '',
    // language to use while the visitor has no surflix_lang cookie (the cookie is only written on a choice)
    defaultLang: await defaultLang(),
    // Play goes through /api/watch (sign in to Jellyfin and start the title) when on; false = links as before.
    // Env PLAY_HANDOFF, the same rule as /api/watch
    playHandoff: handoffTarget() !== null,
  });
}
