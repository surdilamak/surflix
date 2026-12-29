/**
 * BottomTabs (IA stage 2, S2-02): solid tabs at the bottom of phones and tablets (<1024px):
 * Home · Browse · Explore · My Surflix, each an icon (Lucide 20) with its word, the active one in
 * accent, and the open-request count on My Surflix. 64px plus the safe area; never glass and never
 * animated (CREATIVE-DIRECTION §2, §3 Motion). Mounted by SiteBar, so every host gets the same tabs.
 * `--tabs-h` (site-bar.css) pads the page bottom so nothing hides behind the tabs, and lets
 * full-height stages such as Galaxy subtract them.
 */
'use client';

import { Compass, House, LayoutGrid, CircleUser } from 'lucide-react';
import { useLang } from '@/components/connections/lang-provider';
import { AREAS, AreaLink, type SiteArea, type SiteHost } from '@/components/site-links';

const ICONS: Record<SiteArea, typeof House> = {
  home: House,
  browse: LayoutGrid,
  explore: Compass,
  me: CircleUser,
};

export function BottomTabs({ area, host, open }: { area?: SiteArea; host: SiteHost; open: number }) {
  const { t } = useLang();
  return (
    <nav className="sb-tabs" aria-label={t('pb.tabs')}>
        {AREAS.map((a) => {
          const Icon = ICONS[a.area];
          return (
            <AreaLink key={a.area} host={host} path={a.path} current={area === a.area} className="sb-tab">
              <span className="sb-tab-icon">
                <Icon aria-hidden="true" />
                {a.area === 'me' && open > 0 && (
                  <span className="sb-tab-badge" aria-hidden="true">{open > 9 ? '9+' : open}</span>
                )}
              </span>
              <span className="sb-tab-word">{t(a.key)}</span>
              {a.area === 'me' && open > 0 && <span className="sb-sr">{t('hub.nav.openCount', { n: open })}</span>}
            </AreaLink>
          );
        })}
      </nav>
  );
}
