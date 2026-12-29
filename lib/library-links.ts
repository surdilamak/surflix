import { prisma } from '@/lib/db';

/**
 * One query: map `${mediaType}:${tmdbId}` -> Jellyfin item id from the LibraryTitle snapshot.
 * Used so a card can deep-link "Watch" to the title instead of the Jellyfin home.
 */
export async function jellyfinIdsFor(items: { tmdbId: number | null; mediaType: string }[]): Promise<Map<string, string>> {
  const ids = Array.from(new Set(items.map((i) => i.tmdbId).filter((n): n is number => typeof n === 'number')));
  const out = new Map<string, string>();
  if (!ids.length) return out;
  const rows = await prisma.libraryTitle.findMany({
    where: { tmdbId: { in: ids } },
    select: { tmdbId: true, mediaType: true, jellyfinId: true },
  });
  for (const r of rows) out.set(`${r.mediaType}:${r.tmdbId}`, r.jellyfinId);
  return out;
}
