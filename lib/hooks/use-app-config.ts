/**
 * useAppConfig — fetch runtime config from /api/config
 *
 * Workaround for Next.js standalone, which sometimes strips NEXT_PUBLIC_* env vars.
 * Cached in module-level singleton so it does not refetch on every component render.
 */
'use client';

import { useEffect, useState } from 'react';

interface AppConfig {
  jellyfinUrl: string;
  jellyfinServerId?: string;
  appName: string;
  appUrl: string;
  /** Play and Watch go through /api/watch (sign in to Jellyfin web first). Env PLAY_HANDOFF or cookie surflix_play. */
  playHandoff?: boolean;
}

let cachedConfig: AppConfig | null = null;
let configPromise: Promise<AppConfig> | null = null;

/** the same cached fetch outside React (sign-out needs it after the DELETE) */
export function loadAppConfig(): Promise<AppConfig> {
  return fetchConfig();
}

function fetchConfig(): Promise<AppConfig> {
  if (configPromise) return configPromise;
  configPromise = fetch('/api/config')
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (data) {
        cachedConfig = data;
        return data;
      }
      // Fallback
      return {
        jellyfinUrl: '',
        appName: 'Surflix',
        appUrl: '',
      };
    })
    .catch(() => ({
      jellyfinUrl: '',
      appName: 'Surflix',
      appUrl: '',
    }));
  return configPromise;
}

export function useAppConfig(): AppConfig | null {
  const [config, setConfig] = useState<AppConfig | null>(cachedConfig);

  useEffect(() => {
    if (cachedConfig) {
      setConfig(cachedConfig);
      return;
    }
    fetchConfig().then(setConfig);
  }, []);

  return config;
}
