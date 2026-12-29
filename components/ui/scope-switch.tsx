/**
 * Scope switch (IA stage 2, Browse): three segments On Surflix · Not on Surflix yet · Everything.
 *
 * - A radio group with a roving tabindex: Tab enters on the chosen segment, arrows move and choose.
 * - Under 768px the segments show short labels (On Surflix · Not yet · Everything) so they stay on
 *   one line in EN and ID (REVAMP-REVIEW B1). The full words stay as each segment's `aria-label`.
 * - `sticky` pins it under the bar on phones (offset: `--rq2-sticky-top`, default 0).
 * - No counts on segments (review B4).
 * Styles: `.rq2-scope*` in app/(guest)/request.css.
 */
'use client';

import { useRef, type KeyboardEvent } from 'react';
import { cn } from '@/lib/utils';
import { useLang } from '@/components/connections/lang-provider';

export type BrowseScope = 'on' | 'missing' | 'all';

const SCOPES: BrowseScope[] = ['on', 'missing', 'all'];

interface ScopeSwitchProps {
  value: BrowseScope;
  onChange: (scope: BrowseScope) => void;
  sticky?: boolean;
  className?: string;
}

export function ScopeSwitch({ value, onChange, sticky, className }: ScopeSwitchProps) {
  const { t } = useLang();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);

  const onKey = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % SCOPES.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + SCOPES.length) % SCOPES.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = SCOPES.length - 1;
    if (next < 0) return;
    e.preventDefault();
    onChange(SCOPES[next]);
    refs.current[next]?.focus();
  };

  return (
    <div className={cn('rq2-scope-wrap', sticky && 'rq2-scope-wrap--sticky', className)}>
      <div role="radiogroup" aria-label={t('hub.browse2.scope.label')} className="rq2-scope">
        {SCOPES.map((s, i) => {
          const on = s === value;
          const full = t(`hub.browse2.scope.${s}`);
          return (
            <button
              key={s}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={full}
              tabIndex={on ? 0 : -1}
              onClick={() => onChange(s)}
              onKeyDown={(e) => onKey(e, i)}
              className={cn('rq2-scope-seg', on && 'rq2-scope-seg--on')}
            >
              <span className="rq2-scope-full" aria-hidden="true">{full}</span>
              <span className="rq2-scope-short" aria-hidden="true">{t(`hub.browse2.scope.${s}Short`)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
