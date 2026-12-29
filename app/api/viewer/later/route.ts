/**
 * POST /api/viewer/later  { mediaType: 'movie'|'tv', tmdbId: number, save: boolean }
 *
 * Saves a library title to (or removes it from) the signed-in viewer's "Watch later" playlist in
 * Jellyfin, so it also shows up in the Jellyfin apps. Idempotent: saving twice adds it once.
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  addToWatchLater,
  findJellyfinId,
  getWatchLater,
  libraryKey,
  removeFromWatchLater,
} from '@/lib/jellyfin';
import { getViewer } from '@/lib/viewer-session';
import { prisma } from '@/lib/db';

export const dynamic = 'force-dynamic';

const schema = z.object({
  mediaType: z.enum(['movie', 'tv']),
  tmdbId: z.number().int().positive(),
  save: z.boolean(),
});
const NO_STORE = { 'Cache-Control': 'private, no-store' };

export async function POST(req: NextRequest) {
  const session = await getViewer();
  if (!session) return NextResponse.json({ error: 'signin' }, { status: 401, headers: NO_STORE });

  let body;
  try {
    body = schema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: 'invalid' }, { status: 400, headers: NO_STORE });
  }

  try {
    const key = libraryKey(body.mediaType, body.tmdbId);
    const state = await getWatchLater(session.userId);
    const saved = state.entries.get(key);

    if (body.save && !saved) {
      const jellyfinId = await findJellyfinId(body.mediaType, body.tmdbId);
      if (!jellyfinId) return NextResponse.json({ error: 'not-in-library' }, { status: 404, headers: NO_STORE });
      await addToWatchLater(session.userId, jellyfinId, state);
    } else if (!body.save && saved && state.playlistId) {
      await removeFromWatchLater(state.playlistId, saved);
    }
    return NextResponse.json({ ok: true, saved: body.save }, { headers: NO_STORE });
  } catch (err) {
    console.error('[viewer] watch-later failed:', err);
    return NextResponse.json({ error: 'unavailable' }, { status: 502, headers: NO_STORE });
  }
}

/**
 * GET /api/viewer/later -> { items: [{ tmdbId, mediaType, title, year, jellyfinId }] }
 * The viewer's "Watch later" playlist joined with the library snapshot, newest saved first.
 * Titles no longer in the library are left out.
 */
export async function GET() {
  const session = await getViewer();
  if (!session) return NextResponse.json({ error: 'signin' }, { status: 401, headers: NO_STORE });

  let keys: string[];
  try {
    const state = await getWatchLater(session.userId);
    keys = Array.from(state.entries.keys()).reverse(); // playlist order = order added
  } catch (err) {
    console.error('[viewer] watch-later list failed:', err);
    return NextResponse.json({ error: 'unavailable', code: 'upstream' }, { status: 502, headers: NO_STORE });
  }
  if (!keys.length) return NextResponse.json({ items: [] }, { headers: NO_STORE });

  try {
    const wanted = keys.map((key) => {
      const [mediaType, id] = key.split(':');
      return { key, mediaType, tmdbId: parseInt(id, 10) };
    });
    const rows = await prisma.libraryTitle.findMany({
      where: { tmdbId: { in: wanted.map((w) => w.tmdbId) } },
      select: { tmdbId: true, mediaType: true, title: true, year: true, jellyfinId: true },
    });
    const byKey = new Map(rows.map((r) => [`${r.mediaType}:${r.tmdbId}`, r]));
    const items = wanted
      .map((w) => byKey.get(w.key))
      .filter((r): r is NonNullable<typeof r> => !!r)
      .map((r) => ({ tmdbId: r.tmdbId, mediaType: r.mediaType, title: r.title, year: r.year, jellyfinId: r.jellyfinId }));
    return NextResponse.json({ items }, { headers: NO_STORE });
  } catch (err) {
    console.error('[viewer] watch-later join failed:', err);
    return NextResponse.json({ error: 'unavailable', code: 'db' }, { status: 500, headers: NO_STORE });
  }
}
