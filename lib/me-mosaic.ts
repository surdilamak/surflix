/**
 * The signed-out Your account panel's poster mosaic (SITEWIDE-DIRECTION §6.3): the first 5 titles of the landing's
 * "Loved on Surflix" list (LOVED, lib/landing-cinema.ts) that are in the library, with their measured colour as the
 * placeholder. Never throws: a failed lookup returns [] and the panel shows words only.
 */
import { prisma } from '@/lib/db';
import { LOVED } from '@/lib/landing-cinema';

export interface MosaicPoster {
  tmdbId: number;
  mediaType: string;
  title: string;
  jellyfinId: string;
  color: string;
}

const MOSAIC = 5;

export async function meMosaic(): Promise<MosaicPoster[]> {
  try {
    const rows = await prisma.libraryTitle.findMany({
      where: { OR: LOVED.map((l) => ({ tmdbId: l.tmdbId, mediaType: l.mediaType })) },
      select: { tmdbId: true, mediaType: true, title: true, jellyfinId: true },
    });
    const found = new Map(rows.map((r) => [`${r.mediaType}:${r.tmdbId}`, r]));
    const out: MosaicPoster[] = [];
    for (const l of LOVED) {
      const r = found.get(`${l.mediaType}:${l.tmdbId}`);
      if (r?.jellyfinId) out.push({ ...r, color: l.color });
      if (out.length === MOSAIC) break;
    }
    return out;
  } catch {
    return [];
  }
}
