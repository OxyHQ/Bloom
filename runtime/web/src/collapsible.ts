// `Collapsible(open) { … }` on the DOM (the kit's `Collapsible`): its children, shown while `open` is true. What opens it is the screen's
// (a row, a button): it draws no trigger.
//
// It opens by its grid row (`0fr` to `1fr`), so its height follows what it holds with nothing measured, while its content fades in over
// the same timing (300 ms ease-in-out, or `.revealMotion`'s); reduced motion opens and shuts it at once. Shut, it is `inert` and hidden
// from assistive technology, so nothing in it takes the focus; open and at rest it stops clipping, so a ring or a shadow inside it is
// never cut. Focus inside it when it shuts goes back to where it was before it opened. `.revealsOnAppear()`: drawn open, it opens from
// nothing (content that arrives while the person watches). `.keepsMounted(false)`: its content leaves the page once it has shut and comes
// back when it opens (it stays, edits and selections with it, by default).

import { chromeStackChanged } from './chrome-stack';
import { bind, type Child, el, insert } from './core';
import { own, type BloomElement } from './nodes';
import { onCleanup, type Value } from './reactive';
import { type AnimationValue, timingOf } from './timing';

/** The kit's reveal: 300 ms over CSS's ease-in-out. */
export const COLLAPSIBLE_DURATION = 300;
const COLLAPSIBLE_EASING = 'cubic-bezier(0.42, 0, 0.58, 1)';

function reducedMotion(e: HTMLElement): boolean {
  return Boolean(
    e.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
}

/** `Collapsible(open) { … }`: the children, shown while `open` is true. */
export function Collapsible(open: Value<boolean>, ...children: Child[]): BloomElement {
  return collapsible(open, children, COLLAPSIBLE_DURATION);
}

/**
 * The collapsible over `duration` milliseconds (its CSS timing is the root's class's: `bl-grouped-collapse` is the kit's row reveal),
 * what `Collapsible` and `GroupedSectionCollapse` draw.
 */
export function collapsible(
  open: Value<boolean>,
  children: Child[],
  ownDuration: number,
  className?: string,
): BloomElement {
  const root: BloomElement = el(
    'div',
    className ? `bl-collapsible ${className}` : 'bl-collapsible',
  );
  const clip = el('div', 'bl-collapsible-clip');
  const body = el('div', 'bl-collapsible-body');
  insert(body, children);
  clip.appendChild(body);
  root.appendChild(clip);

  let duration = ownDuration;
  let keepsMounted = true;
  let shown = false;
  let moved = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let parked: globalThis.Node[] = [];
  let previous: HTMLElement | null = null;

  const view = () => root.ownerDocument.defaultView;
  /** Shut: its content leaves the page (`.keepsMounted(false)`); open: it comes back. */
  const park = (away: boolean) => {
    if (away && parked.length === 0 && !keepsMounted) {
      parked = [...body.childNodes];
      for (const node of parked) body.removeChild(node);
    } else if (!away && parked.length > 0) {
      for (const node of parked) body.appendChild(node);
      parked = [];
    }
  };
  const settle = () => {
    timer = undefined;
    root.toggleAttribute('data-settled', shown);
    if (!shown) park(true);
  };
  /** Open or shut, played over the timing (`animate`) or at rest at once (its first state). */
  const draw = (on: boolean, animate: boolean) => {
    clearTimeout(timer);
    const was = shown;
    shown = on;
    if (on) {
      park(false);
      const active = root.ownerDocument.activeElement;
      if (active instanceof HTMLElement && !root.contains(active)) previous = active;
    } else if (was && root.contains(root.ownerDocument.activeElement)) {
      // The focus inside it goes back to where it was; a place that is gone or inert leaves it nowhere.
      const back = previous?.isConnected && !previous.closest('[inert]') ? previous : null;
      if (back) back.focus({ preventScroll: true });
      else (root.ownerDocument.activeElement as HTMLElement | null)?.blur?.();
    }
    root.toggleAttribute('data-open', on);
    root.toggleAttribute('inert', !on);
    // A strip pinned under the toolbar that folds (Home's tabs under the logo's tap) leaves the top chrome stack now, not once its height has closed:
    // the toolbar is transparent again in this frame when nothing is under it (`chrome-stack.ts`).
    if (was !== on) chromeStackChanged(root);
    root.setAttribute('aria-hidden', String(!on));
    root.removeAttribute('data-settled');
    const ms = animate && !reducedMotion(root) ? duration : 0;
    if (ms === 0 || was === on) settle();
    else timer = setTimeout(settle, ms);
  };

  let first = true;
  bind(open, (value) => {
    draw(!!value, !first);
    if (!first) moved = true;
    first = false;
  });
  onCleanup(() => {
    clearTimeout(timer);
    if (frame) view()?.cancelAnimationFrame?.(frame);
  });

  return own(
    root,
    {
      revealMotion: (motion: Value<string | AnimationValue | null | undefined>) =>
        bind(motion, (m) => {
          const play = timingOf(m);
          duration = play?.duration ?? ownDuration;
          root.style.setProperty('--bl-collapsible-duration', `${duration}ms`);
          root.style.setProperty('--bl-collapsible-easing', play?.easing ?? COLLAPSIBLE_EASING);
        }),
      // Drawn open: drawn shut, then opened on the next frame through the same motion.
      revealsOnAppear: (v: Value<boolean | null | undefined> = true) =>
        bind(v, (on) => {
          if (on === false || !shown || moved || frame) return;
          draw(false, false);
          frame = view()?.requestAnimationFrame?.(() => draw(true, true)) ?? 0;
        }),
      keepsMounted: (v: Value<boolean>) =>
        bind(v, (keep) => {
          keepsMounted = keep !== false;
          park(!shown);
        }),
    },
    'collapsible',
  );
}

/** The kit's row reveal (`GroupedSection`'s `REVEAL_TRANSITION`): 320 ms, its easing `bl-grouped-collapse`'s in `nodes.css`. */
export const GROUPED_COLLAPSE_DURATION = 320;

/**
 * `GroupedSectionCollapse(open) { rows }`: rows of a `GroupedSection` shown while `open`, revealed and hidden in place (the kit's: its
 * `Collapsible` over 320 ms on `cubic-bezier(0.22, 1, 0.36, 1)`). Its rows are the section's: set apart from the row above it and from
 * each other as the section's other rows are (`nodes.css`, `.bl-grouped-collapse`), and shut it is no row at all (no separator, no room).
 */
export function GroupedSectionCollapse(open: Value<boolean>, ...children: Child[]): BloomElement {
  return collapsible(open, children, GROUPED_COLLAPSE_DURATION, 'bl-grouped-collapse');
}
