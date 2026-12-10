// Bloom's one backdrop (`overlay/Backdrop`): the page frosted, washed and dimmed behind every overlay (a dialog, a sheet, a
// story, the media viewer), over the whole window from the first frame. Its look is one rule (`.bl-backdrop`, `nodes.css`)
// and its fade one timing: in over 280 ms on `cubic-bezier(0.33, 1, 0.68, 1)`, out over 150 ms `ease-out` (a dialog's root
// fades on them in CSS). An overlay whose content moves on its own (a sheet unfolding from its control, a picture growing out
// of its thumbnail) fades its backdrop on this timing all the same, never as part of that motion (`backdropOpacity`).

import { el } from './core';

/** The fade in: 280 ms on `cubic-bezier(0.33, 1, 0.68, 1)` (a dialog's `bl-dialog-fade`). */
export const BACKDROP_IN_MS = 280;
export const BACKDROP_IN_CURVE = [0.33, 1, 0.68, 1] as const;
/** The fade out: 150 ms `ease-out` (a dialog's `bl-dialog-out`). */
export const BACKDROP_OUT_MS = 150;
export const BACKDROP_OUT_CURVE = [0, 0, 0.58, 1] as const;

/** The backdrop: a press on it is the overlay's dismissal, `label` its name for assistive technology. */
export function Backdrop(label?: string, className?: string): HTMLButtonElement {
  const backdrop = el('button', className ? `bl-backdrop ${className}` : 'bl-backdrop');
  backdrop.type = 'button';
  if (label) backdrop.setAttribute('aria-label', label);
  return backdrop;
}

/** The backdrop's opacity `elapsed` ms into its fade from `from` to `to` (in when it rises, out when it falls). */
export function backdropOpacity(from: number, to: number, elapsed: number): number {
  const rising = to >= from;
  const duration = rising ? BACKDROP_IN_MS : BACKDROP_OUT_MS;
  const t = Math.min(1, Math.max(0, elapsed / duration));
  const [x1, y1, x2, y2] = rising ? BACKDROP_IN_CURVE : BACKDROP_OUT_CURVE;
  return from + (to - from) * cubicBezier(x1, y1, x2, y2, t);
}

/** CSS's `cubic-bezier(x1, y1, x2, y2)` at `t` (the browser's solver: Newton's steps, then bisection). */
export function cubicBezier(x1: number, y1: number, x2: number, y2: number, t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const x = (u: number) => ((ax * u + bx) * u + cx) * u;
  const dx = (u: number) => (3 * ax * u + 2 * bx) * u + cx;
  let u = t;
  for (let i = 0; i < 8; i++) {
    const error = x(u) - t;
    if (Math.abs(error) < 1e-7) return ((ay * u + by) * u + cy) * u;
    const slope = dx(u);
    if (Math.abs(slope) < 1e-6) break;
    u -= error / slope;
  }
  let lo = 0;
  let hi = 1;
  u = t;
  while (lo < hi) {
    const value = x(u);
    if (Math.abs(value - t) < 1e-7) break;
    if (t > value) lo = u;
    else hi = u;
    u = (lo + hi) / 2;
    if (hi - lo < 1e-7) break;
  }
  return ((ay * u + by) * u + cy) * u;
}
