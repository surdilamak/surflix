/**
 * A short, soft two-note chime made with the Web Audio API (no audio file, no dependency).
 *
 * Browsers only allow sound after the visitor has interacted with the page (autoplay policy), so
 * `playChime` does nothing until then: it checks `navigator.userActivation` where available and
 * otherwise a flag set by `armChime()` on the first pointer / key press.
 */
'use client';

let ctx: AudioContext | null = null;
let interacted = false;
let armed = false;

/** Start listening for the first interaction. Safe to call more than once. */
export function armChime(): void {
  if (armed || typeof window === 'undefined') return;
  armed = true;
  const mark = () => {
    interacted = true;
    window.removeEventListener('pointerdown', mark, true);
    window.removeEventListener('keydown', mark, true);
  };
  window.addEventListener('pointerdown', mark, true);
  window.addEventListener('keydown', mark, true);
}

function hasInteracted(): boolean {
  const ua = (navigator as Navigator & { userActivation?: { hasBeenActive: boolean } }).userActivation;
  return interacted || !!ua?.hasBeenActive;
}

export function playChime(): void {
  if (typeof window === 'undefined' || !hasInteracted()) return;
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return;
  try {
    ctx = ctx ?? new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    const now = ctx.currentTime;
    // two sine notes a fifth apart (E5 -> B5), quiet and quickly faded
    [
      { f: 659.25, at: 0 },
      { f: 987.77, at: 0.12 },
    ].forEach(({ f, at }) => {
      const osc = ctx!.createOscillator();
      const gain = ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      gain.gain.setValueAtTime(0.0001, now + at);
      gain.gain.exponentialRampToValueAtTime(0.08, now + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.45);
      osc.connect(gain).connect(ctx!.destination);
      osc.start(now + at);
      osc.stop(now + at + 0.5);
    });
  } catch {
    // sound is a nicety; never break the page over it
  }
}
