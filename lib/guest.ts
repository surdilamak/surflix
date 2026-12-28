/**
 * Guest alias resolution helpers.
 *
 * Context: a Guest record can have `mergedIntoId` (result of the merge-guests-by-name migration).
 * All request reads/writes must follow the alias to the canonical (root) before the operation.
 */

import { prisma } from './db';

const MAX_HOPS = 10;

/**
 * Resolve guestId to the canonical guestId.
 * If the guest does not exist, return null.
 * If the guest has mergedIntoId, follow the chain to the root.
 */
export async function resolveCanonicalGuestId(guestId: string): Promise<string | null> {
  let currentId = guestId;
  for (let i = 0; i < MAX_HOPS; i++) {
    const g = await prisma.guest.findUnique({
      where: { id: currentId },
      select: { id: true, mergedIntoId: true },
    });
    if (!g) return null;
    if (!g.mergedIntoId) return g.id;
    currentId = g.mergedIntoId;
  }
  // cycle / corrupt chain — fallback to last known
  console.warn('[Guest] Alias chain too deep for', guestId);
  return currentId;
}

/**
 * Resolve and fetch canonical Guest record (with optional includes).
 */
export async function resolveCanonicalGuest(guestId: string) {
  const canonicalId = await resolveCanonicalGuestId(guestId);
  if (!canonicalId) return null;
  return prisma.guest.findUnique({ where: { id: canonicalId } });
}

/** Save the guest's last language (from the surflix_lang cookie) so server notifications use their language. */
export async function touchGuestLang(guestId: string, cookieLang: string | undefined | null): Promise<void> {
  if (cookieLang !== 'en' && cookieLang !== 'id') return;
  await prisma.guest.updateMany({ where: { id: guestId, NOT: { lang: cookieLang } }, data: { lang: cookieLang } }).catch(() => {});
}

/**
 * Move a merged guest's Notification and TitleFollow rows to the surviving guest.
 * Follows are deduped on the unique key (guestId, tmdbId, mediaType): when the survivor already
 * follows the title, the duplicate's row is dropped and the survivor's row is kept.
 */
export async function moveGuestRows(fromId: string, toId: string): Promise<{ notifications: number; follows: number }> {
  if (fromId === toId) return { notifications: 0, follows: 0 };
  return prisma.$transaction(async (tx) => {
    const notifications = (await tx.notification.updateMany({ where: { guestId: fromId }, data: { guestId: toId } })).count;
    const mine = await tx.titleFollow.findMany({ where: { guestId: toId }, select: { tmdbId: true, mediaType: true } });
    const have = new Set(mine.map((f) => `${f.mediaType}:${f.tmdbId}`));
    const theirs = await tx.titleFollow.findMany({ where: { guestId: fromId } });
    let follows = 0;
    for (const f of theirs) {
      if (have.has(`${f.mediaType}:${f.tmdbId}`)) {
        await tx.titleFollow.delete({ where: { id: f.id } });
      } else {
        await tx.titleFollow.update({ where: { id: f.id }, data: { guestId: toId } });
        follows++;
      }
    }
    return { notifications, follows };
  });
}

/** Safety net for guests merged before rows were moved: sweep every merged guest into its canonical guest. */
export async function sweepMergedGuestRows(): Promise<number> {
  const merged = await prisma.guest.findMany({
    where: { mergedIntoId: { not: null }, OR: [{ notifications: { some: {} } }, { follows: { some: {} } }] },
    select: { id: true },
  });
  let n = 0;
  for (const g of merged) {
    const canonical = await resolveCanonicalGuestId(g.id);
    if (!canonical || canonical === g.id) continue;
    try {
      await moveGuestRows(g.id, canonical);
      n++;
    } catch (err) {
      console.warn('[Guest] sweep failed for', g.id, (err as Error).message);
    }
  }
  return n;
}
