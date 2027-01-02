/**
 * Stage fit (owner 2027-01-02, "fit the screen + peek"): from 1024 the film map and Watch order stages take the
 * height the first screen has left below the bar and the page head, minus a peek, so the top of what follows the
 * stage shows above the fold. Measured, not guessed: the page head changes height with the title, a back link,
 * the saga tip and the fonts.
 *
 *   height = clamp(min, innerHeight - top of `view` in the page - `below` - peek, max)
 *
 * `below` = stage chrome under the view (the film map's legend). Sets `--fit-h` on the view; the CSS reads it
 * from 1024 only, so phones and tablets keep their own heights (they get 0 from `on()` and the var is removed).
 */
import { useLayoutEffect } from 'react';

export const FIT_QUERY = '(min-width: 1024px)';

export interface StageFit {
  /** px of the next section to show above the fold */
  peek: number;
  min: number;
  max: number;
  /** px of stage chrome under the view */
  below?: () => number;
}

export function fitHeight(view: HTMLElement, o: StageFit): number {
  const top = view.getBoundingClientRect().top + window.scrollY;
  const avail = window.innerHeight - top - (o.below?.() ?? 0) - o.peek;
  return Math.round(Math.max(o.min, Math.min(o.max, avail)));
}

/**
 * Keeps `--fit-h` on `ref` current: on mount (before the stage's own effects measure it), on resize, once the
 * fonts have loaded, and whenever `head` (the page head above the stage) changes size. `deps` re-run it when the
 * limits change (a saga's world height).
 */
export function useStageFit(
  ref: React.RefObject<HTMLElement | null>,
  opts: () => StageFit,
  deps: React.DependencyList = []
) {
  useLayoutEffect(() => {
    const view = ref.current;
    if (!view) return;
    const mq = window.matchMedia(FIT_QUERY);
    const run = () => {
      if (!mq.matches) {
        view.style.removeProperty('--fit-h');
        return;
      }
      const h = `${fitHeight(view, opts())}px`;
      if (view.style.getPropertyValue('--fit-h') !== h) view.style.setProperty('--fit-h', h);
    };
    run();
    const ro = new ResizeObserver(run);
    const head = view.closest('.rx-page')?.querySelector('.ph');
    if (head) ro.observe(head);
    window.addEventListener('resize', run);
    mq.addEventListener('change', run);
    let live = true;
    document.fonts?.ready.then(() => live && run());
    return () => {
      live = false;
      ro.disconnect();
      window.removeEventListener('resize', run);
      mq.removeEventListener('change', run);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
