/**
 * The LibraryTitle snapshot (synced from Jellyfin) is the source of truth for "this title is on Surflix".
 * Jellyseerr's mediaInfo can lag behind or be missing entirely (lists built from our own Request table
 * have none), so every Hub list route runs its items through `markOnSurflix` before responding:
 * an item in the snapshot gets mediaInfo.status = 5 (Available), which is what PosterCard's
 * "In Surflix" badge and useTitleState read. Items not in the snapshot are left untouched.
 *
 * Server only (Prisma). Run it on the response, not before caching, so a fresh sync shows up
 * without waiting for a route's in-memory cache to expire.
 */
import { prisma } from '@/lib/db';

const PARTIALLY_AVAILABLE = 4; // JELLYSEERR_STATUS.PARTIALLY_AVAILABLE (already shows the badge)
const AVAILABLE = 5; // JELLYSEERR_STATUS.AVAILABLE

interface ListItem {
  id: number;
  mediaType?: string;
  mediaInfo?: { id?: number; tmdbId?: number; status?: number } | null;
}

/** "movie:123" keys of the given items that are in the library snapshot. */
export async function libraryKeys(items: Array<{ id: number; mediaType?: string }>): Promise<Set<string>> {
  const ids = Array.from(
    new Set(items.filter((i) => i.mediaType === 'movie' || i.mediaType === 'tv').map((i) => i.id)),
  );
  if (ids.length === 0) return new Set();
  const rows = await prisma.libraryTitle.findMany({
    where: { tmdbId: { in: ids } },
    select: { tmdbId: true, mediaType: true },
  });
  return new Set(rows.map((r) => `${r.mediaType}:${r.tmdbId}`));
}

/** Is this one title in the library snapshot? */
export async function isInLibrary(tmdbId: number, mediaType: string): Promise<boolean> {
  const row = await prisma.libraryTitle.findUnique({
    where: { tmdbId_mediaType: { tmdbId, mediaType } },
    select: { id: true },
  });
  return !!row;
}

/**
 * Returns a copy of `items` where titles in the snapshot are marked Available. Never throws: if the
 * DB read fails the items come back unchanged (Jellyseerr's own status still applies).
 */
export async function markOnSurflix<T extends ListItem>(items: T[]): Promise<T[]> {
  if (!items?.length) return items ?? [];
  let keys: Set<string>;
  try {
    keys = await libraryKeys(items);
  } catch (err) {
    console.error('[library-overlay] snapshot lookup failed:', (err as Error).message);
    return items;
  }
  if (keys.size === 0) return items;
  return items.map((item) => {
    if (!keys.has(`${item.mediaType}:${item.id}`)) return item;
    const status = item.mediaInfo?.status;
    if (status === AVAILABLE || status === PARTIALLY_AVAILABLE) return item;
    return {
      ...item,
      mediaInfo: { ...(item.mediaInfo ?? {}), id: item.mediaInfo?.id ?? 0, tmdbId: item.id, status: AVAILABLE },
    } as T;
  });
}
