/**
 * Reference Portal — Galaxy page body (client): loads the sky, then hands it to <Galaxy>.
 */
'use client';

import { useEffect, useState } from 'react';
import { Galaxy, type GalaxyData } from './galaxy';
import { useLang } from './lang-provider';

export function GalaxyPage() {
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

  if (error) return <p className="rx-page rx-state" role="alert">{t('rx.error')}</p>;
  return <Galaxy data={data} onPreview={setPreview} />;
}
