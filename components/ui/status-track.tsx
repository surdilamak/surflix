/**
 * Status track (IA stage 2): where a request is, in four steps
 * Requested · Approved · Downloading · Ready to watch.
 *
 * - Done steps and the current step are lit in accent ("you are here"); the last step is green.
 * - Partly ready lights the last step green as the current step.
 * - Declined ends the track at step 2 with a problem mark; Delayed marks step 3 (it stalls after approval). A
 *   problem stop is terminal: the steps after it are not drawn at all (UX audit 2027-01 M5), so the track does not
 *   read as "declined for now, still in the pipe". The grid keeps four columns, so the steps stay where they were.
 * - The one celebratory gesture of the product: when the status turns AVAILABLE while the track is
 *   mounted, the last segment fills green once (400ms). Off under prefers-reduced-motion.
 *
 * Use it only while a request is in flight, and in the requester's "just turned ready" moment
 * (REVAMP-REVIEW T1). Styles: `.rq2-track*` in app/(guest)/request.css.
 */
'use client';

import { useEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { useLang } from '@/components/connections/lang-provider';
import type { GuestStatus } from './status-chip';

const STEPS = ['PENDING_ADMIN', 'APPROVED', 'PROCESSING', 'AVAILABLE'] as const;

type StepState = 'todo' | 'done' | 'current' | 'problem';

/** index of the current step and whether it is a problem stop */
function position(status: GuestStatus): { at: number; problem: boolean } {
  switch (status) {
    case 'PENDING_ADMIN':
      return { at: 0, problem: false };
    case 'APPROVED':
    case 'ON_SCHEDULE':
      return { at: 1, problem: false };
    case 'PROCESSING':
      return { at: 2, problem: false };
    case 'PARTIALLY_AVAILABLE':
    case 'AVAILABLE':
      return { at: 3, problem: false };
    case 'REJECTED':
      return { at: 1, problem: true };
    case 'FAILED':
      return { at: 2, problem: true };
    default:
      return { at: -1, problem: false };
  }
}

interface StatusTrackProps {
  status: GuestStatus;
  className?: string;
}

export function StatusTrack({ status, className }: StatusTrackProps) {
  const { t } = useLang();
  const { at, problem } = position(status);
  const done = status === 'AVAILABLE';

  // fill the last segment once when the status turns ready while mounted
  const prev = useRef(status);
  const [celebrate, setCelebrate] = useState(false);
  useEffect(() => {
    if (prev.current !== status && status === 'AVAILABLE') setCelebrate(true);
    prev.current = status;
  }, [status]);

  const stateOf = (i: number): StepState => {
    if (done) return 'done';
    if (i < at) return 'done';
    if (i === at) return problem ? 'problem' : 'current';
    return 'todo';
  };

  // terminal stops (REJECTED, FAILED) end the track at their own step
  const steps = problem ? STEPS.slice(0, at + 1) : STEPS;

  return (
    <ol
      className={cn('rq2-track', celebrate && 'rq2-track--celebrate', className)}
      aria-label={t('hub.track.label')}
    >
      {steps.map((step, i) => {
        const state = stateOf(i);
        // the track's end: no line after it (a problem stop or Ready to watch)
        const end = i === steps.length - 1;
        const last = i === STEPS.length - 1;
        // a declined or delayed stop, and a partly ready last step, show their own word
        const label =
          state === 'problem' || (last && status === 'PARTIALLY_AVAILABLE')
            ? t(`hub.status.${status}`)
            : t(`hub.status.${step}`);
        const lit = state === 'done' || state === 'current';
        return (
          <li
            key={step}
            className={cn('rq2-track-step', `rq2-track-step--${state}`, last && lit && 'rq2-track-step--ready')}
            aria-current={state === 'current' || state === 'problem' ? 'step' : undefined}
          >
            <span className="rq2-track-rail" aria-hidden="true">
              <span className="rq2-track-dot" />
              {!end && (
                <span className="rq2-track-line">
                  <span className="rq2-track-fill" />
                </span>
              )}
            </span>
            <span className="rq2-track-label">
              {label}
              {state === 'done' && <span className="sr-only"> ({t('hub.track.done')})</span>}
              {(state === 'current' || state === 'problem') && (
                <span className="sr-only"> ({t('hub.track.now')})</span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
