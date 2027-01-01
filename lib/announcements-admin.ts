/** Shared guard + error helpers for /api/admin/announcements/*. */
import { NextResponse } from 'next/server';
import { prisma } from './db';
import { getSession } from './session';
import { sameOrigin } from './announcements';
import { checkRateLimit, getClientIp } from './rate-limit';

export const err = (status: number, code: string, error: string, extra?: object) =>
  NextResponse.json({ error, code, ...extra }, { status, headers: { 'Cache-Control': 'no-store' } });

export const ok = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

/** Admin session + (for writes) same-origin + a write rate limit. Returns the username or an error response. */
export async function guard(req: Request, write: boolean): Promise<{ admin: string } | { res: NextResponse }> {
  const session = await getSession();
  if (!session.isLoggedIn) return { res: err(401, 'unauthorized', 'Unauthorized') };
  if (write) {
    if (!sameOrigin(req)) return { res: err(403, 'forbidden', 'Cross-origin request refused') };
    const rl = await checkRateLimit({ ipAddress: getClientIp(req.headers), endpoint: 'admin-announce-write', max: 120, windowMs: 600_000 });
    if (!rl.allowed) return { res: err(429, 'rateLimited', 'Too many changes, try again in a few minutes') };
  }
  return { admin: session.username || 'admin' };
}

export async function logEvent(type: string, admin: string, id: string, extra: object = {}) {
  await prisma.eventLog
    .create({ data: { type, payload: JSON.stringify({ id, admin, ...extra }) } })
    .catch(() => {});
}

export async function readJson(req: Request): Promise<unknown | undefined> {
  if (!(req.headers.get('content-type') || '').includes('application/json')) return undefined;
  try {
    return await req.json();
  } catch {
    return undefined;
  }
}

export function zodMessage(e: { issues: { path: PropertyKey[]; message: string }[] }) {
  return e.issues.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message)).join('; ');
}
