/**
 * Sync the Jellyfin library snapshot -> LibraryTitle table.
 *
 * File names in Jellyfin are often dirty (release group, resolution). If Name looks dirty,
 * use the folder name (without "(year)"), then OriginalTitle as a fallback.
 * Needs JELLYFIN_URL + JELLYFIN_API_KEY on the server.
 */

import { prisma } from '@/lib/db';
import { reconcileAvailableFromLibrary, runNotificationHousekeeping } from '@/lib/notifications';

const DIRTY = /\.(mkv|mp4)|1080p|BluRay|WEB-?DL|WEBRip|x26[45]|MIRCrew|PSArips|Encoded|Dolby|GalaxyRG|RMZ|RARBG|YAWN|\[|\{|\(\d{4}\)|^[A-Za-z0-9]+(\.[A-Za-z0-9]+){3,}/i;

interface JfItem {
  Id: string;
  Name: string;
  OriginalTitle?: string;
  Type: string;
  Path?: string;
  ProductionYear?: number;
  DateCreated?: string;
  PremiereDate?: string;
  Genres?: string[];
  ProviderIds?: Record<string, string>;
  People?: Array<{ Name: string; Type: string }>;
}

export function cleanTitle(item: JfItem): string {
  let title = item.Name;
  if (DIRTY.test(title)) {
    const folder = (item.Path || '').split('/').slice(-2, -1)[0] || '';
    const f = folder.replace(/\s*\(\d{4}\)\s*$/, '').replace(/\.\d{4}$/, '').trim();
    title = (f && !DIRTY.test(f) ? f : null) || item.OriginalTitle || title;
  }
  return title.replace(/\s*\(\d{4}\)\s*$/, '').trim();
}

export async function syncLibraryFromJellyfin() {
  const base = process.env.JELLYFIN_URL?.replace(/\/+$/, '');
  const key = process.env.JELLYFIN_API_KEY;
  if (!base || !key) throw new Error('JELLYFIN_URL / JELLYFIN_API_KEY belum di-set di server');

  const url =
    `${base}/Items?Recursive=true&IncludeItemTypes=Movie,Series&HasTmdbId=true` +
    `&Fields=ProviderIds,ProductionYear,Genres,OriginalTitle,Path,People,DateCreated,PremiereDate`;
  const res = await fetch(url, {
    headers: { Authorization: `MediaBrowser Token="${key}"` },
    signal: AbortSignal.timeout(60000),
  });
  if (!res.ok) throw new Error(`Jellyfin API error ${res.status}`);
  const items: JfItem[] = (await res.json())?.Items ?? [];

  let created = 0;
  let updated = 0;
  const seen = new Set<string>();
  for (const i of items) {
    const tmdbId = parseInt(i.ProviderIds?.Tmdb ?? '', 10);
    const mediaType = i.Type === 'Movie' ? 'movie' : i.Type === 'Series' ? 'tv' : null;
    if (!tmdbId || !mediaType) continue;
    const k = `${mediaType}:${tmdbId}`;
    if (seen.has(k)) continue;
    seen.add(k);

    const title = cleanTitle(i);
    const data = {
      title,
      originalTitle: i.OriginalTitle && i.OriginalTitle !== title ? i.OriginalTitle : null,
      year: i.ProductionYear ?? null,
      jellyfinId: i.Id,
      addedAt: i.DateCreated ? new Date(i.DateCreated) : null,
      releasedAt: i.PremiereDate && !Number.isNaN(Date.parse(i.PremiereDate)) ? new Date(i.PremiereDate) : null,
      genres: (i.Genres ?? []).join(', ') || null,
      directors: (i.People ?? []).filter((p) => p.Type === 'Director').map((p) => p.Name).slice(0, 3).join(', ') || null,
    };
    const where = { tmdbId_mediaType: { tmdbId, mediaType } };
    const had = await prisma.libraryTitle.findUnique({ where });
    await prisma.libraryTitle.upsert({ where, create: { tmdbId, mediaType, ...data }, update: data });
    had ? updated++ : created++;
  }

  // Rows Jellyfin no longer has (deleted, or re-identified to another TMDB id) are removed, or a
  // re-identified title would be listed twice forever. Guard: a Jellyfin answer that would remove
  // more than 10% of the library is treated as a bad response and nothing is removed.
  let pruned = 0;
  const rows = await prisma.libraryTitle.findMany({ select: { id: true, tmdbId: true, mediaType: true } });
  const stale = rows.filter((r) => !seen.has(`${r.mediaType}:${r.tmdbId}`));
  if (stale.length && seen.size > 0 && stale.length <= Math.max(5, Math.floor(rows.length * 0.1))) {
    pruned = (await prisma.libraryTitle.deleteMany({ where: { id: { in: stale.map((r) => r.id) } } })).count;
  } else if (stale.length) {
    console.warn(`[LibrarySync] ${stale.length} of ${rows.length} titles missing from Jellyfin; not pruning (guard)`);
  }

  // Requests that are still "active" but whose title is now in the library become AVAILABLE
  let reconciled = 0;
  try {
    reconciled = (await reconcileAvailableFromLibrary()).updated;
  } catch (err) {
    console.warn('[LibrarySync] reconcile failed:', (err as Error).message);
  }

  await runNotificationHousekeeping(true);

  return { total: seen.size, created, updated, pruned, reconciled };
}

// ── Auto-sync (triggered by the Jellyseerr MEDIA_AVAILABLE webhook) ──────────────────────
// A series can fire many events in a row, so they are merged: one sync per
// debounce window. State lives in process memory (enough: this container is a single Node process).
const SYNC_DEBOUNCE_MS = 30_000;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let syncRunning = false;
let syncAgain = false;

async function runScheduledSync() {
  if (syncRunning) {
    syncAgain = true; // a new event arrived while the sync was running: run once more after it finishes
    return;
  }
  syncRunning = true;
  try {
    const r = await syncLibraryFromJellyfin();
    await prisma.eventLog.create({ data: { type: 'library.autosync', payload: JSON.stringify(r) } });
    console.log(`[LibrarySync] auto-sync: ${r.created} baru, ${r.updated} diupdate (total ${r.total})`);
  } catch (err) {
    console.warn('[LibrarySync] auto-sync gagal:', (err as Error).message);
  } finally {
    syncRunning = false;
    if (syncAgain) {
      syncAgain = false;
      scheduleLibrarySync();
    }
  }
}

/** Schedule a library sync (debounced). Safe to call many times; never throws. */
export function scheduleLibrarySync() {
  if (!process.env.JELLYFIN_URL || !process.env.JELLYFIN_API_KEY) return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    void runScheduledSync();
  }, SYNC_DEBOUNCE_MS);
}
