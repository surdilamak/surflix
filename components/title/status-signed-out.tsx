/**
 * Title page status block, signed out (copy §16.1 "Signed out", TITLE-PAGE.md "Action stack"; frames 151-4835,
 * 151-5484, 151-5677, sign-in flow 163-7062). D16.3: a signed-out visitor never gets Suggest an improvement,
 * Notify me or Request; the next step is always Sign in (the page's one Primary; the bar's Sign in is
 * Secondary on this page) plus Get access as a Text button.
 *
 *  - available / partly           Account needed · Sign in → returns with Play focused (use-signin-return)
 *  - none / soon / declined / delayed   Not on Surflix yet or Coming soon · Sign in to request → the
 *                                 request form opens once signed in (F3). Declined and Delayed are
 *                                 requester-only, so a signed-out visitor sees Not on Surflix.
 *  - follow / mine / processing / requested   the request's chip · hub.title.out.follow · Sign in
 *  - house rule (not on Surflix, nobody asked, D16.5)   the reason, no button, a help link (Uli m6)
 *  - checking                     StatusChecking (no button that could flash first)
 *
 * The block takes the hook result (`ts`) from the dispatcher, so the page runs useTitleState once and both
 * blocks can be fed fixtures. Styles: status-tile.css + status-blocks.css.
 */
'use client';

import Link from 'next/link';
import { useLang } from '@/components/connections/lang-provider';
import { useViewer } from '@/components/connections/viewer-provider';
import { GetAccessButton } from '@/components/get-access-dialog';
import type { TitlePageState, TitleStateResult } from '@/lib/hooks/use-title-state';
import type { TitleType } from '@/lib/title-page-types';
import {
  ActionRow,
  ActionSkeleton,
  ChipSkeleton,
  chipForRequestStatus,
  StatusChip,
  StatusLine,
  StatusTile,
  tpBtn,
  type TitleChipState,
} from './status-tile';
import { armSigninReturn } from './use-signin-return';
import './status-blocks.css';

/** what both status blocks need to know about the title (the partial page has no house rule or date) */
export interface TitleStatusInput {
  type: TitleType;
  tmdbId: number;
  title: string;
  posterPath?: string | null;
  houseRuleBlocked?: boolean;
  releaseDate?: string | null;
  /** Jellyseerr media status (1-5) from the loader; the hook reads it as `mediaInfo.status` */
  jsStatus?: number | null;
}

export const titlePath = (d: Pick<TitleStatusInput, 'type' | 'tmdbId'>) => `/title/${d.type}/${d.tmdbId}`;

/** D16.5: the house rule shows only while the title is not on Surflix and nobody has asked for it */
export function houseRuleApplies(d: TitleStatusInput, page: TitlePageState): boolean {
  return !!d.houseRuleBlocked && (page === 'none' || page === 'soon' || page === 'declined' || page === 'delayed');
}

/** chip for a title someone is waiting on (an open Surflix request, or busy in Jellyseerr only) */
export function busyChip(page: TitlePageState, openStatus: string | null): TitleChipState {
  if (page === 'processing') return 'downloading';
  if (page === 'requested') return 'requested';
  const c = chipForRequestStatus(openStatus);
  return c === 'none' ? 'requested' : c;
}

/** "Out on 14 March 2027." in the page language, or "Not out yet." without a usable date */
export function useSoonLine(releaseDate: string | null | undefined): string {
  const { t, lang } = useLang();
  const d = releaseDate ? new Date(`${releaseDate.slice(0, 10)}T00:00:00`) : null;
  if (!d || Number.isNaN(d.getTime())) return t('hub.title.soon.line.nodate');
  const date = new Intl.DateTimeFormat(lang === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
  return t('hub.title.soon.line', { date });
}

/** checking: a chip and a button-height placeholder, the words for screen readers only */
export function StatusChecking() {
  const { t } = useLang();
  return (
    <StatusTile busy>
      <ChipSkeleton />
      <span className="sr-only" role="status">
        {t('hub.title.checking')}
      </span>
      <ActionSkeleton />
    </StatusTile>
  );
}

/** house rule, signed in or out: the reason, no button (F18) */
export function StatusHouseRule({ helpLink }: { helpLink?: boolean }) {
  const { t } = useLang();
  return (
    <StatusTile>
      <StatusChip state="houseRule" />
      <StatusLine>{t('hub.form.houseRuleBlocked.body')}</StatusLine>
      {helpLink && (
        <Link href="/me/settings#help" className={tpBtn('text', 'tp-btn--inline')}>
          {t('hub.title.houseRule.how')}
        </Link>
      )}
    </StatusTile>
  );
}

export function StatusSignedOut({ details, ts }: { details: TitleStatusInput; ts: TitleStateResult }) {
  const { t } = useLang();
  const viewer = useViewer();
  const soonLine = useSoonLine(details.releaseDate);
  const { page } = ts;
  const path = titlePath(details);

  if (page === 'checking') return <StatusChecking />;
  if (houseRuleApplies(details, page)) return <StatusHouseRule helpLink />;

  const getAccess = <GetAccessButton className={tpBtn('text')} />;

  if (page === 'available' || page === 'partly') {
    return (
      <StatusTile>
        <StatusChip state="account" />
        <StatusLine>{t('hub.ql.onSurflix.line')}</StatusLine>
        <ActionRow>
          <button
            type="button"
            className={tpBtn('primary')}
            onClick={() => {
              armSigninReturn(details.type, details.tmdbId, 'watch');
              viewer.openLogin('watch', { next: path });
            }}
          >
            {t('viewer.signinShort')}
          </button>
          {getAccess}
        </ActionRow>
      </StatusTile>
    );
  }

  if (page === 'follow' || page === 'mine' || page === 'processing' || page === 'requested') {
    return (
      <StatusTile>
        <StatusChip state={busyChip(page, ts.openStatus)} />
        <StatusLine>{t('hub.title.out.follow')}</StatusLine>
        <ActionRow>
          <button type="button" className={tpBtn('primary')} onClick={() => viewer.openLogin('request', { next: path })}>
            {t('viewer.signinShort')}
          </button>
          {getAccess}
        </ActionRow>
      </StatusTile>
    );
  }

  // none, soon (declined and delayed are requester-only: a signed-out visitor sees Not on Surflix)
  const soon = page === 'soon';
  return (
    <StatusTile>
      <StatusChip state={soon ? 'soon' : 'none'} />
      <StatusLine>{soon ? soonLine : t('hub.ql.missing.line')}</StatusLine>
      <ActionRow>
        <button
          type="button"
          className={tpBtn('primary')}
          onClick={() => {
            armSigninReturn(details.type, details.tmdbId, 'request');
            viewer.openLogin('request', { next: `${path}?request=1` });
          }}
        >
          {t('hub.ql.signinRequest')}
        </button>
        {getAccess}
      </ActionRow>
    </StatusTile>
  );
}
