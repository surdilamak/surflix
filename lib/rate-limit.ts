/**
 * Simple Rate Limiter (DB-backed, per IP + endpoint)
 *
 * Window-based: within 1 hour, max N requests per IP.
 * Suitable for small scale. If traffic grows, migrate to Redis.
 */

import { prisma } from './db';

const RATE_LIMIT_MAX = parseInt(process.env.RATE_LIMIT_MAX || '10');
const WINDOW_MS = parseInt(process.env.RATE_LIMIT_WINDOW_MS || '3600000'); // 1 hour

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: Date;
}

export async function checkRateLimit(params: {
  ipAddress: string;
  endpoint: string;
  max?: number;
  /** optional shorter window (ms) for page-level limits; default is the hourly window */
  windowMs?: number;
}): Promise<RateLimitResult> {
  const max = params.max || RATE_LIMIT_MAX;
  const windowMs = params.windowMs || WINDOW_MS;
  const now = new Date();
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);

  // Cleanup old entries (best effort, don't block the request)
  prisma.rateLimit
    .deleteMany({
      where: { windowStart: { lt: new Date(now.getTime() - WINDOW_MS * 2) } },
    })
    .catch(() => {}); // ignore errors

  // Upsert counter
  const record = await prisma.rateLimit.upsert({
    where: {
      ipAddress_endpoint_windowStart: {
        ipAddress: params.ipAddress,
        endpoint: params.endpoint,
        windowStart,
      },
    },
    update: { count: { increment: 1 } },
    create: {
      ipAddress: params.ipAddress,
      endpoint: params.endpoint,
      windowStart,
      count: 1,
    },
  });

  const resetAt = new Date(windowStart.getTime() + windowMs);
  const remaining = Math.max(0, max - record.count);

  return {
    allowed: record.count <= max,
    remaining,
    resetAt,
  };
}

/**
 * Extract IP from Next.js request headers
 * Handles reverse proxy (X-Forwarded-For)
 */
export function getClientIp(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim();
  }
  return headers.get('x-real-ip') || 'unknown';
}
