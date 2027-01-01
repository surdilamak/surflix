'use client';
import { useEffect } from 'react';
import { HERO_COOKIE } from '@/lib/hero-pin';

/**
 * Keeps the hero backdrop the server picked for this visit. A session cookie (no max-age): the same title on
 * every Home view until the browser closes, a new random one next session. Host-only on purpose, the landing
 * lives on the apex only.
 */
export function HeroPin({ pin }: { pin: number }) {
  useEffect(() => {
    if (!document.cookie.split('; ').some((c) => c.startsWith(`${HERO_COOKIE}=`))) {
      document.cookie = `${HERO_COOKIE}=${pin}; path=/; samesite=lax${location.protocol === 'https:' ? '; secure' : ''}`;
    }
  }, [pin]);
  return null;
}
