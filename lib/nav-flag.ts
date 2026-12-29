/**
 * IA stage 2 navigation flag. Server only (Node runtime): read it in server components and route
 * handlers, never in middleware.
 *
 * Precedence: cookie `surflix_nav=v2` -> on, `surflix_nav=v1` -> off, otherwise env `NAV_V2=1` -> on.
 * Default: off.
 */
import { cookies } from 'next/headers';

export const NAV_COOKIE = 'surflix_nav';

export async function navV2(): Promise<boolean> {
  const c = (await cookies()).get(NAV_COOKIE)?.value;
  if (c === 'v2') return true;
  if (c === 'v1') return false;
  return process.env.NAV_V2 === '1';
}
