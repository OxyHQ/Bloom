// What `.animation(motion, value?)` plays on the web: a motion token's timing or an `Animation` of the app's own (the
// standard library's `Animation`: `duration` milliseconds over the cubic-bezier `curve`, after `wait`), as the browser's
// transitions over the scope's custom properties (`nodes.css`'s `.bl-animated`), and, with a value, the view's own size
// when a change of that value resizes it, as SwiftUI animates a frame that changes under `.animation(_:value:)`.
import { bind } from './core';
import { onCleanup, type Value } from './reactive';
import * as tokens from './tokens.generated';

/** The standard library's `Animation` as the compiler hands it over: `duration` and `wait` in milliseconds, `curve` a cubic-bezier. */
export interface AnimationValue {
  readonly duration: number;
  readonly curve: readonly number[];
  readonly wait: number;
}

/** A motion as the browser plays it: its length, its CSS curve and its wait, in milliseconds. */
export interface Timing {
  readonly duration: number;
  readonly easing: string;
  readonly wait: number;
}

/** A motion token (`fade`, the spring `select` sampled into `linear()`) or an `Animation`, as the browser plays it. */
export function timingOf(motion: string | AnimationValue | null | undefined): Timing | undefined {
  if (motion == null) return undefined;
  if (typeof motion === 'string') {
    const play = tokens.motion[motion];
    return play && { duration: play.duration, easing: play.easing, wait: 0 };
  }
  const [x1 = 0, y1 = 0, x2 = 1, y2 = 1] = motion.curve;
  return {
    duration: Math.max(0, Number(motion.duration) || 0),
    easing: `cubic-bezier(${x1}, ${y1}, ${x2}, ${y2})`,
    wait: Math.max(0, Number(motion.wait) || 0),
  };
}

// Starting a size animation immediately restores its initial width/height. In a
// stack this changes the space available to every other view. Read the resting
// layout once for the whole frame before any of its animations start.
type PrepareResize = () => (() => void) | undefined;
const pendingResizes = new Set<PrepareResize>();
let resizeFrame: number | undefined;

function scheduleResize(prepare: PrepareResize): void {
  pendingResizes.add(prepare);
  resizeFrame ??= requestAnimationFrame(() => {
    resizeFrame = undefined;
    const starts: (() => void)[] = [];
    for (const measure of pendingResizes) {
      const start = measure();
      if (start) starts.push(start);
    }
    pendingResizes.clear();
    for (const start of starts) start();
  });
}

function reducedMotion(e: HTMLElement): boolean {
  return Boolean(
    e.ownerDocument.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
}

/**
 * The scope's timing on `e` (`--bl-motion-duration`, `--bl-motion-easing`, `--bl-motion-wait`, inherited by what is inside
 * it) and, with a `value`, its gate: shut until the value changes, open for the timing's length after each change. A change
 * of the value that resizes `e` plays the size too: from the size it had (the one it shows, when a resize is still playing)
 * to the one the browser lays out, over the same timing, the runtime measuring it (`ResizeObserver`), never the app.
 */
export function animate(
  e: HTMLElement,
  motion: Value<string | AnimationValue | null | undefined>,
  value?: Value<unknown>,
): void {
  let play: Timing | undefined;
  bind(motion, (m) => {
    play = timingOf(m);
    if (play === undefined) {
      e.style.removeProperty('--bl-motion-duration');
      e.style.removeProperty('--bl-motion-easing');
      e.style.removeProperty('--bl-motion-wait');
      return;
    }
    e.style.setProperty('--bl-motion-duration', `${play.duration}ms`);
    e.style.setProperty('--bl-motion-easing', play.easing);
    e.style.setProperty('--bl-motion-wait', `${play.wait}ms`);
  });
  if (value === undefined) return;
  // Shut until the value changes, open for the motion's length (and the view's wait) after it does.
  e.style.setProperty('--bl-motion-on', '0');
  let shut: ReturnType<typeof setTimeout> | undefined;
  let first = true;
  // The size: the one last laid out, the one a change resizes from, and the resize playing.
  let size: { width: number; height: number } | undefined;
  let from: { width: number; height: number } | undefined;
  let flight: Animation | undefined;
  // The size is played from a frame of its own, never from the observer's callback: starting it there sets the view back to the size it
  // had inside the callback, a change of what the observer and every observer round it (Alia's light) watch, the browser's
  // "ResizeObserver loop". The observer only keeps the size last laid out; a change of the value reads the size it lays out in the next
  // animation frame (before that frame is drawn, so the first frame drawn is the resize's start), and plays from the one it had. While a
  // resize plays the observer is not watching: its frames are its own, never a layout to answer.
  const land = (resize: Animation) => {
    if (flight !== resize) return;
    flight = undefined;
    observer?.observe(e);
  };
  const measure = () => {
    const shown = getComputedStyle(e);
    return shown.boxSizing === 'border-box' && shown.width.endsWith('px')
      ? { width: Number.parseFloat(shown.width), height: Number.parseFloat(shown.height) }
      : { width: e.offsetWidth, height: e.offsetHeight };
  };
  const prepareResize: PrepareResize = () => {
    const start = from;
    from = undefined;
    if (!start || !e.isConnected) return;
    const next = measure();
    size = next;
    if (!play || play.duration <= 0 || reducedMotion(e) || !e.animate) return;
    const wide = Math.abs(start.width - next.width) >= 0.5;
    const tall = Math.abs(start.height - next.height) >= 0.5;
    if (!wide && !tall) return;
    const box = (s: { width: number; height: number }) => ({
      ...(wide ? { width: `${s.width}px` } : {}),
      ...(tall ? { height: `${s.height}px` } : {}),
    });
    const { duration, easing, wait } = play;
    return () => {
      const resize = e.animate([box(start), box(next)], {
        duration,
        delay: wait,
        easing,
        fill: 'backwards',
      });
      flight = resize;
      observer?.unobserve(e);
      resize.onfinish = () => land(resize);
      resize.oncancel = () => land(resize);
    };
  };
  const observer =
    typeof ResizeObserver === 'undefined'
      ? undefined
      : new ResizeObserver(([entry]) => {
          const box = entry?.borderBoxSize?.[0];
          size = box
            ? { width: box.inlineSize, height: box.blockSize }
            : { width: e.offsetWidth, height: e.offsetHeight };
        });
  observer?.observe(e);
  bind(value, () => {
    if (first) {
      first = false;
      return;
    }
    // The size it shows: mid-resize, the size the running resize has reached.
    if (flight) {
      const shown = getComputedStyle(e);
      const borderBox = shown.boxSizing === 'border-box';
      from = borderBox
        ? { width: Number.parseFloat(shown.width), height: Number.parseFloat(shown.height) }
        : { width: e.offsetWidth, height: e.offsetHeight };
      const playing = flight;
      flight.cancel();
      land(playing);
    } else from = size;
    if (from && typeof requestAnimationFrame === 'function') scheduleResize(prepareResize);
    const wait =
      (Number.parseFloat(e.style.getPropertyValue('--bl-motion-delay')) || 0) + (play?.wait ?? 0);
    e.style.setProperty('--bl-motion-on', '1');
    // A change over a timing of no length is drawn at once and committed as it is (the browser's style, read once its
    // bindings, a mask's included, have written it), so the next change plays from it: a reveal placed at its start
    // instantly, then played to its end (`.animation(placing ? .linear(duration: 0) : reveal, placing)`).
    if ((play?.duration ?? 0) <= 0)
      queueMicrotask(() => queueMicrotask(() => void getComputedStyle(e).opacity));
    clearTimeout(shut);
    shut = setTimeout(
      () => {
        e.style.setProperty('--bl-motion-on', '0');
        from = undefined;
      },
      (play?.duration ?? 0) + wait + 50,
    );
  });
  onCleanup(() => {
    clearTimeout(shut);
    if (pendingResizes.delete(prepareResize) && !pendingResizes.size && resizeFrame !== undefined) {
      cancelAnimationFrame(resizeFrame);
      resizeFrame = undefined;
    }
    observer?.disconnect();
    flight?.cancel();
  });
}
