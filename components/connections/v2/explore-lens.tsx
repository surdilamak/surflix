/**
 * ExploreLens (IA stage 2, round 2): the one lens switch on every Explore page,
 * "Connections · Watch in order · Galaxy" (frames 75:3654, 105:3650, 106:3796, 107:3983, 109:4064).
 *
 * On an index page every lens points to that feature's index. On a title page pass `film` (and
 * `sagaId`): each lens then points to the same title, and a lens that does not apply is left out
 * (no saga = no Watch in order, no connections = no Connections). One lens left = not rendered.
 */
'use client';

import { usePortal } from '@/lib/hooks/use-portal';
import { useLang } from '../lang-provider';
import { useOneDomain } from '@/components/one-domain-context';

export type ExploreLensKey = 'map' | 'order' | 'galaxy';

export function ExploreLens({
  current,
  film,
  sagaId,
  hasMap = true,
  className,
}: {
  current: ExploreLensKey;
  /** title context: `${mediaType}:${tmdbId}` */
  film?: string;
  sagaId?: string | null;
  hasMap?: boolean;
  className?: string;
}) {
  const { portalPath } = usePortal();
  const { t } = useLang();
  const one = useOneDomain();
  const p = (path: string) => portalPath(path) || path;

  let items: Array<{ k: ExploreLensKey; href: string; label: string }>;
  if (film) {
    const [mt, id] = film.split(':');
    items = [
      ...(hasMap ? [{ k: 'map' as const, href: p(`/${mt}/${id}`), label: t('hub.explore.connections.name') }] : []),
      ...(sagaId ? [{ k: 'order' as const, href: `${p(`/timeline/${sagaId}`)}?film=${film}`, label: t('hub.explore.order.name') }] : []),
      { k: 'galaxy' as const, href: `${p('/galaxy')}?select=${film}`, label: t('hub.explore.galaxy.name') },
    ];
  } else {
    items = [
      { k: 'map', href: portalPath('') || '/', label: t('hub.explore.connections.name') },
      { k: 'order', href: p('/timeline'), label: t('hub.explore.order.name') },
      { k: 'galaxy', href: p('/galaxy'), label: t('hub.explore.galaxy.name') },
    ];
  }
  if (items.length < 2) return null;

  // ONE_DOMAIN (round 2, C4): Catalog's segmented control, full width under the header below 1024 and in the
  // PageHeader aside from 1024. Still a <nav> of links with aria-current, not a radiogroup.
  if (one) {
    return (
      <nav className={`seg seg--full rx-lens1${className ? ` ${className}` : ''}`} aria-label={t(film ? 'lens.label' : 'lens.labelIndex')}>
        {items.map((it) =>
          it.k === current ? (
            <span key={it.k} className="seg-item" aria-current="page">{it.label}</span>
          ) : (
            <a key={it.k} className="seg-item" href={it.href}>{it.label}</a>
          )
        )}
      </nav>
    );
  }

  return (
    <nav className={`rx-lens${className ? ` ${className}` : ''}`} aria-label={t(film ? 'lens.label' : 'lens.labelIndex')}>
      {items.map((it) =>
        it.k === current ? (
          <span key={it.k} aria-current="page">{it.label}</span>
        ) : (
          <a key={it.k} href={it.href}>{it.label}</a>
        )
      )}
    </nav>
  );
}
