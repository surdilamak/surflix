/**
 * Reference Portal — Galaxy page body (client): loads the sky, then hands it to <Galaxy>.
 * Moved from app/referensi/galaxy/page.tsx so the page can read the IA stage 2 flag on the server.
 */
'use client';

import { useEffect, useState } from 'react';
import { Galaxy, type GalaxyData } from './galaxy';
import { useLang } from './lang-provider';

export function GalaxyPage({ v2 = false }: { v2?: boolean }) {
  const { t } = useLang();
  const [data, setData] = useState<GalaxyData | null>(null);
  const [error, setError] = useState(false);
  const [preview, setPreview] = useState(false);

  useEffect(() => {
    fetch(`/api/connections/galaxy${preview ? '?pending=1' : ''}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then(setData)
      .catch(() => setError(true));
  }, [preview]);

  if (error) return <p className={v2 ? 'rx-page rx-state' : 'ref-empty'} role="alert">{t(v2 ? 'rx.error' : 'detail.error')}</p>;
  return <Galaxy data={data} onPreview={setPreview} v2={v2} />;
}
