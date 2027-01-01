/** Session cookie holding the landing hero's pool index (random per browser session, see HeroPin). */
export const HERO_COOKIE = 'surflix_hero';

/** The pinned index if the cookie holds a valid one for a pool of `n`, else a fresh random index. */
export function heroPin(raw: string | undefined, n: number): { pin: number; fresh: boolean } {
  if (raw && /^\d{1,3}$/.test(raw) && Number(raw) < n) return { pin: Number(raw), fresh: false };
  return { pin: Math.floor(Math.random() * n), fresh: true };
}
