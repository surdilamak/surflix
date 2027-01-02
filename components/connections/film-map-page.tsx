/**
 * Reference Portal — one film's map (client): loads the map data and the library row, then hands both to
 * <FilmMapV2> (frames 75:3654 / 75:3897). A title that is in the library but has no map yet gets a "no map yet" page.
 */
'use client';

import { useEffect, useState } from 'react';
import { notFound, useParams } from 'next/navigation';
import { useAppConfig } from '@/lib/hooks/use-app-config';
import type { GraphData } from '@/components/connections/connection-graph';
import type { SagaHere } from '@/lib/connections';
import { prefetchTitleFacts } from '@/components/connections/title-facts';
import { FilmMapV2, type LibTitle } from '@/components/connections/v2/film-map';

export function FilmMapPage() {
  const params = useParams<{ type: string; id: string }>();
  // Only /movie/<id> & /tv/<id>; anything else (e.g. /admin/...) is a 404, not an empty film
  if (!['movie', 'tv'].includes(params.type) || !/^\d+$/.test(params.id)) notFound();

  const config = useAppConfig();
  const [data, setData] = useState<(GraphData & { saga?: SagaHere | null }) | null>(null);
  const [lib, setLib] = useState<LibTitle | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    // the facts do not depend on the map data: ask for them now instead of after it arrives
    if (['movie', 'tv'].includes(params.type) && /^\d+$/.test(params.id)) prefetchTitleFacts(params.type, params.id);
    setData(null);
    setLib(null);
    fetch(`/api/connections?type=${params.type}&id=${params.id}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d: GraphData & { saga?: SagaHere | null }) => {
        setData(d);
        // the director for the meta line (and the "no map yet" page): always ask for the library row
        fetch(`/api/library/title?type=${params.type}&id=${params.id}`)
          .then((r) => (r.ok ? r.json() : null))
          .then(setLib)
          .catch(() => {});
      })
      .catch(() => setError(true));
  }, [params.type, params.id]);

  return (
    <FilmMapV2
      data={data}
      lib={lib}
      error={error}
      jellyfinUrl={config?.jellyfinUrl}
      serverId={config?.jellyfinServerId}
      ready={!!config}
      type={params.type}
      id={params.id}
    />
  );
}
