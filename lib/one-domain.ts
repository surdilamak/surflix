/**
 * ONE_DOMAIN flag. Edge-safe (no `next/*` imports): the middleware must read it.
 *
 * Precedence: cookie `surflix_host=one` -> on, `surflix_host=split` -> off, otherwise env
 * `ONE_DOMAIN=1` -> on. Default: off. One-domain on forces the v2 navigation (see lib/nav-flag.ts).
 */
export const HOST_COOKIE = 'surflix_host';

export function oneDomainFrom(cookieValue: string | undefined | null): boolean {
  if (cookieValue === 'one') return true;
  if (cookieValue === 'split') return false;
  return oneDomainEnv();
}

/** Env only. For background work with no browser (Telegram, push payloads, email). */
export function oneDomainEnv(): boolean {
  return process.env.ONE_DOMAIN === '1';
}
