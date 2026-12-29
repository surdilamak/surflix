/**
 * Empty State — when there is no data
 *
 * Two shapes:
 * - v1 (default): the centred icon tile + title + description used by today's Hub pages. Unchanged.
 * - v2 (IA stage 2, `variant="v2"`): words, not an icon. One sentence about what is not here, one about
 *   why, then one action. Left-aligned on the page edge, 560px max (REVAMP-REVIEW B5).
 *   Styles: `.rq2-empty*` in app/(guest)/request.css.
 */
'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';
import { Icons, IconName } from './icons';

interface EmptyStateV1Props {
  variant?: 'v1';
  icon?: IconName;
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
}

export interface EmptyStateV2Props {
  variant: 'v2';
  /** what is not here, e.g. Nothing requested yet */
  sentence: string;
  /** why, or what to do about it */
  why?: string;
  /** one action; `kind` defaults to secondary (accent only when it is the page's next step) */
  action?: {
    label: string;
    onClick?: () => void;
    href?: string;
    kind?: 'primary' | 'secondary';
  };
  /** optional extra content under the words (e.g. the "Found outside the library" row) */
  children?: ReactNode;
  /** live region for results that change under the person (search, filters) */
  live?: boolean;
}

type EmptyStateProps = EmptyStateV1Props | EmptyStateV2Props;

export function EmptyState(props: EmptyStateProps) {
  if (props.variant === 'v2') return <EmptyStateV2 {...props} />;
  const { icon = 'Search', title, description, action } = props;
  const Icon = Icons[icon];

  return (
    <div className="flex flex-col items-center justify-center py-16 text-center">
      <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-rq bg-rq-surface">
        <Icon className="h-7 w-7 text-rq-accent" />
      </div>
      <h3 className="text-lg font-semibold tracking-tight">{title}</h3>
      {description && (
        <p className="mt-2 max-w-xs text-[13px] leading-relaxed text-rq-muted">
          {description}
        </p>
      )}
      {action && (
        <button onClick={action.onClick} className="rq-btn rq-btn-secondary mt-5">
          {action.label}
        </button>
      )}
    </div>
  );
}

function EmptyStateV2({ sentence, why, action, children, live }: EmptyStateV2Props) {
  const cls = `rq-btn ${action?.kind === 'primary' ? 'rq-btn-primary' : 'rq-btn-secondary'} rq2-empty-action`;
  return (
    <div className="rq2-empty" role={live ? 'status' : undefined}>
      <p className="rq2-empty-sentence">{sentence}</p>
      {why && <p className="rq2-empty-why">{why}</p>}
      {action &&
        (action.href ? (
          <Link href={action.href} className={cls} onClick={action.onClick}>
            {action.label}
          </Link>
        ) : (
          <button type="button" className={cls} onClick={action.onClick}>
            {action.label}
          </button>
        ))}
      {children}
    </div>
  );
}
