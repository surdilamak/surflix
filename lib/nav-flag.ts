/**
 * IA stage 2 navigation flag. Server only (Node runtime): read it in server components and route
 * handlers, never in middleware.
 *
 * Precedence: cookie `surflix_nav=v2` -> on, `surflix_nav=v1` -> off, otherwise env `NAV_V2=1` -> on.
 * Default: off.
 */
import { cookies } from 'next/headers';
import { HOST_COOKIE, oneDomainFrom } from './one-domain';

export const NAV_COOKIE = 'surflix_nav';
/** Cinematic landing opt-in cookie: `cine` = on, `off` = off (set via /api/nav?lp=cine|off|clear). */
export const LP_COOKIE = 'surflix_lp';

/** ONE_DOMAIN flag for server components and route handlers (cookie surflix_host, then env). */
export async function oneDomain(): Promise<boolean> {
  return oneDomainFrom((await cookies()).get(HOST_COOKIE)?.value);
}

export async function navV2(): Promise<boolean> {
  if (await oneDomain()) return true; // one-domain forces the v2 navigation
  const c = (await cookies()).get(NAV_COOKIE)?.value;
  if (c === 'v2') return true;
  if (c === 'v1') return false;
  return process.env.NAV_V2 === '1';
}

/**
 * Cinematic landing flag (landing-cinematic PLAN §2.3). Cookie `surflix_lp=cine` -> on, `surflix_lp=off` -> off,
 * otherwise env `LANDING_CINEMA=1` -> on. Default: off. It only matters when ONE_DOMAIN is on, because the
 * cinematic landing replaces `SignedOut` inside Home v3; callers combine the two.
 */
export async function landingCinema(): Promise<boolean> {
  const c = (await cookies()).get(LP_COOKIE)?.value;
  if (c === 'cine') return true;
  if (c === 'off') return false;
  return process.env.LANDING_CINEMA === '1';
}
