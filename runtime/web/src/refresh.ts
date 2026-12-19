// Pull to refresh on the DOM: `.refreshable({ refreshing, onRefresh, onPull })` on a `VirtualList`. The document never stretches (`page.css`:
// `overscroll-behavior: none`, so the browser's own pull to refresh is off), and the list's own gesture is the pull: a finger dragged down while
// the scroller the list is in (the window, a pane, a sheet's body) is at its top, or a trackpad's scroll up past that top. The pull is the
// finger's travel at `DRAG_RATE`, up to `PULL_MAX`; let go past `PULL_REST` it runs `onRefresh` and the list is refreshing until the app's
// `refreshing` is false again, as Android's (`Refresh.kt`). The standard disc moves nothing; a pull the toolbar's own view draws stretches the top chrome
// stack (`--bl-pull-stretch`: the toolbar's row grows, `nodes.css`), and the content, which follows the toolbar in the flow, goes down with it and comes back
// as it is let go, the whole screen as one rubber band.
//
// What shows the pull is the app's when it gives `onPull`: its own view (a toolbar's logo) is told the pull's progress, 0 to 1 at the threshold,
// as it changes, held at 1 from a release past it until the app says it is refreshing, and 0 then and after; the app draws `refreshing` itself.
// Without `onPull` the list draws the standard one: Bloom's spinner on a disc that comes down from the toolbar's foot with the pull, hung from a
// line at the list's top held at the chrome's foot (`.bl-vlist-refresh`, sticky, taking no room, there only while a pull is), turning with the
// pull, and spinning at `PULL_REST` while refreshing. Under reduced motion the disc fades in with the pull instead of turning, and a pull let go short is gone at once.

import { doc } from './core';
import { $v, callback, effect, onCleanup, untrack, type Value } from './reactive';
import { spinnerPathD } from './shape-morph/frames';
import { VIEWBOX } from './shape-morph/constants';
import { spinnerGlyph } from './spinner';

/** The pull, in px, at which a release refreshes; the standard disc rests this far below the toolbar while refreshing (Android's `REST`). */
export const PULL_REST = 64;
/** A pull follows the finger at half its travel (Android's `DRAG_RATE`). */
export const DRAG_RATE = 0.5;
/** The farthest a pull goes. */
export const PULL_MAX = PULL_REST * 1.6;
/** How long a release past the threshold waits for the app to say it is refreshing (an action done at once never says so). */
export const REFRESH_WAIT_MS = 1000;
/** A trackpad's scroll past the top has ended once no wheel event has come for this long. */
export const WHEEL_END_MS = 160;
/** A pull let go short of the threshold goes back in this long (none under reduced motion). */
export const SETTLE_MS = 200;
/** How far the screen's top toolbar stretches at most with a pull the toolbar's own view draws, and the pull over which it gets most of the way there. */
export const STRETCH_MAX = 48;
export const STRETCH_RANGE = 64;
/** A released pull's stretch goes back in this long. */
export const STRETCH_BACK_MS = 300;
/** The standard disc's side, and its spinner's. */
const DISC = 40;
const GLYPH = 22;

/** The pull, in px, of a finger's (or a trackpad's) travel down past the top. */
export function pullDistance(travel: number): number {
  return Math.min(PULL_MAX, Math.max(0, travel * DRAG_RATE));
}

/** How far a pull is to its threshold: 0 at rest, 1 at the threshold and past it. */
export function pullProgress(pull: number): number {
  return Math.min(1, Math.max(0, pull / PULL_REST));
}

/** The top toolbar's stretch, in px, for a pull of `pull` px: a rubber band, quick at first and slower and slower towards `STRETCH_MAX`. */
export function pullStretch(pull: number): number {
  return pull <= 0 ? 0 : STRETCH_MAX * (1 - Math.exp(-pull / STRETCH_RANGE));
}

/** Whether a pull let go now refreshes. */
export function pullRefreshes(pull: number): boolean {
  return pull >= PULL_REST;
}

/** What `.refreshable(…)` is given: `{ refreshing, onRefresh, onPull }`, or a binding a pull writes `true` (the app writes `false` when done). */
export type RefreshValue =
  | {
      readonly refreshing?: boolean;
      readonly onRefresh?: (() => unknown) | null;
      readonly onPull?: ((progress: number) => unknown) | null;
    }
  | readonly [Value<boolean>, (value: boolean) => unknown];

interface RefreshOptions {
  readonly refreshing: boolean;
  readonly onRefresh: (() => unknown) | undefined;
  readonly onPull: ((progress: number) => unknown) | undefined;
}

function options(value: RefreshValue | null | undefined): RefreshOptions {
  if (value == null) return { refreshing: false, onRefresh: undefined, onPull: undefined };
  if (Array.isArray(value)) {
    const [get, set] = value as readonly [Value<boolean>, (value: boolean) => unknown];
    return { refreshing: $v(get) === true, onRefresh: () => set(true), onPull: undefined };
  }
  const record = value as Exclude<RefreshValue, readonly unknown[]>;
  return {
    refreshing: $v(record.refreshing as Value<boolean> | undefined) === true,
    onRefresh: callback(record.onRefresh),
    onPull: callback(record.onPull),
  };
}

function reducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

/** Where a pull stands: none, under the finger, let go past the threshold (waiting for the app), refreshing, or going back. */
export type PullPhase = 'idle' | 'pulling' | 'requested' | 'refreshing' | 'settling';

/** What draws a pull: the app's view through `onPull`, or the standard disc. */
interface PullView {
  show(pull: number, phase: PullPhase): void;
  stop(): void;
}

/** The app's own view: told the progress as it changes (held at 1 once let go past the threshold, 0 once refreshing), never at the first frame. */
function appIndicator(tell: () => ((progress: number) => unknown) | undefined): PullView {
  let told = 0;
  return {
    show(pull, phase) {
      const progress = phase === 'requested' ? 1 : phase === 'refreshing' ? 0 : pullProgress(pull);
      if (progress === told) return;
      told = progress;
      void tell()?.(progress);
    },
    stop() {
      if (told !== 0) void tell()?.(0);
      told = 0;
    },
  };
}

/**
 * The standard disc, on a line at the top of `list` held at the chrome's foot (0 high): it comes down out of the toolbar's foot by the pull
 * (a transform, so nothing is laid out again), its spinner's first shape turning with it, and Bloom's spinner while refreshing. Built at the first
 * pull and gone after: the first frame has none.
 */
function standardIndicator(list: HTMLElement): PullView {
  let line: HTMLElement | undefined;
  let disc: HTMLElement | undefined;
  let still: SVGPathElement | undefined;
  let spinning: SVGSVGElement | undefined;
  const d = doc();
  const build = () => {
    disc = d.createElement('div');
    disc.className = 'bl-refresh-disc';
    disc.setAttribute('aria-hidden', 'true');
    const svg = d.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('class', 'bl-refresh-still');
    svg.setAttribute('viewBox', `0 0 ${VIEWBOX} ${VIEWBOX}`);
    svg.setAttribute('width', String(GLYPH));
    svg.setAttribute('height', String(GLYPH));
    still = d.createElementNS('http://www.w3.org/2000/svg', 'path');
    still.setAttribute('d', spinnerPathD(0));
    still.setAttribute('fill', 'currentColor');
    svg.appendChild(still);
    disc.appendChild(svg);
    line = d.createElement('div');
    line.className = 'bl-vlist-refresh';
    line.setAttribute('aria-hidden', 'true');
    line.appendChild(disc);
    list.prepend(line);
  };
  return {
    show(pull, phase) {
      if (!disc) build();
      const box = disc as HTMLElement;
      const busy = phase === 'requested' || phase === 'refreshing';
      const at = busy ? PULL_REST : pull;
      const progress = pullProgress(at);
      box.style.transform = `translateY(${at - DISC}px) scale(${busy ? 1 : Math.round((0.4 + 0.6 * progress) * 1000) / 1000})`;
      const glyph = box.firstElementChild as SVGSVGElement;
      if (busy) {
        if (!spinning) {
          spinning = spinnerGlyph(GLYPH);
          glyph.replaceWith(spinning);
        }
        return;
      }
      box.style.opacity = String(Math.round((0.3 + 0.7 * progress) * 1000) / 1000);
      // Under reduced motion it fades in; else it turns with the pull too.
      glyph.style.transform = reducedMotion() ? '' : `rotate(${progress * 288 - 90}deg)`;
    },
    stop() {
      line?.remove();
      line = disc = still = spinning = undefined;
    },
  };
}

/**
 * What scrolls `e` vertically: itself or the nearest box above it that scrolls (a bounded host's pane, a sheet's body), or null for the
 * window's (the document's own scroll, where a screen's list or scroll area is in the flow). Read when it is asked, never at build.
 */
export function scrollerOf(e: HTMLElement): HTMLElement | null {
  const page = e.ownerDocument;
  for (
    let up: HTMLElement | null = e;
    up && up !== page.body && up !== page.documentElement;
    up = up.parentElement
  ) {
    if (/auto|scroll/.test(getComputedStyle(up).overflowY)) return up;
  }
  return null;
}

/** The pull's gesture and state on `list`, in the scroller `scroller()` names (null: the window's), as `.refreshable(value)` asks. */
export function pullToRefresh(
  list: HTMLElement,
  scroller: () => HTMLElement | null,
  value: Value<RefreshValue | null | undefined>,
): void {
  let current: RefreshOptions = options(untrack(() => $v(value)));
  let phase: PullPhase = 'idle';
  let pull = 0;
  let wait: ReturnType<typeof setTimeout> | undefined;
  let frame = 0;
  let view: PullView | undefined;
  const viewOf = (): PullView => {
    view ??= current.onPull ? appIndicator(() => current.onPull) : standardIndicator(list);
    return view;
  };
  // The screen's top chrome stack stretches with a pull its own view draws (`--bl-pull-stretch`, `nodes.css`: part of the toolbar's foot, so the content flows down with
  // it in the same frame), and goes back once it is let go.
  // The screen is known once the list is in it (at the first pull, never at build).
  const screenOf = () => list.closest<HTMLElement>('.bl-top-toolbar-screen');
  let screen: HTMLElement | null = null;
  let stretched = 0;
  let back = 0;
  const stretchTo = (px: number) => {
    if (!screen) return;
    stretched = px;
    if (px < 0.5) screen.style.removeProperty('--bl-pull-stretch');
    else screen.style.setProperty('--bl-pull-stretch', `${Math.round(px * 10) / 10}px`);
  };
  const stretchBack = () => {
    if (back || stretched === 0) return;
    if (reducedMotion() || typeof globalThis.requestAnimationFrame !== 'function') {
      stretchTo(0);
      return;
    }
    const from = stretched;
    let start: number | undefined;
    const step = (now: number) => {
      back = 0;
      start ??= now;
      const t = Math.min(1, (now - start) / STRETCH_BACK_MS);
      stretchTo(from * (1 - t) ** 3);
      if (t < 1) back = globalThis.requestAnimationFrame(step);
    };
    back = globalThis.requestAnimationFrame(step);
  };
  const stretch = () => {
    if (!current.onPull) return;
    if (phase === 'pulling') screen ??= screenOf();
    if (!screen) return;
    if (phase === 'pulling' && !reducedMotion()) {
      if (back) globalThis.cancelAnimationFrame?.(back);
      back = 0;
      stretchTo(pullStretch(pull));
    } else stretchBack();
  };
  const show = () => {
    viewOf().show(pull, phase);
    stretch();
  };
  const done = () => {
    phase = 'idle';
    pull = 0;
    view?.stop();
    view = undefined;
    stretchBack();
  };
  // Back to rest: at once under reduced motion, else over `SETTLE_MS`, easing out.
  const settle = () => {
    clearTimeout(wait);
    if (pull <= 0 || reducedMotion() || typeof globalThis.requestAnimationFrame !== 'function') {
      done();
      return;
    }
    phase = 'settling';
    const from = pull;
    let start: number | undefined;
    const step = (now: number) => {
      frame = 0;
      if (phase !== 'settling') return;
      start ??= now;
      const t = Math.min(1, (now - start) / SETTLE_MS);
      pull = from * (1 - t) ** 3;
      show();
      if (t < 1) frame = globalThis.requestAnimationFrame(step);
      else done();
    };
    frame = globalThis.requestAnimationFrame(step);
  };
  const begin = () => {
    if (frame) globalThis.cancelAnimationFrame?.(frame);
    frame = 0;
    phase = 'pulling';
  };
  const move = (travel: number) => {
    pull = pullDistance(travel);
    show();
  };
  const release = () => {
    if (phase !== 'pulling') return;
    if (!pullRefreshes(pull) || !current.onRefresh) {
      settle();
      return;
    }
    phase = 'requested';
    show();
    void current.onRefresh();
    // The app may never say it is refreshing (an action done at once): not for ever.
    wait = setTimeout(() => {
      if (phase === 'requested') settle();
    }, REFRESH_WAIT_MS);
    if (untrack(() => options($v(value))).refreshing) refreshingNow(true);
  };
  const refreshingNow = (now: boolean) => {
    if (now) {
      if (phase === 'refreshing') return;
      clearTimeout(wait);
      if (frame) globalThis.cancelAnimationFrame?.(frame);
      frame = 0;
      phase = 'refreshing';
      pull = PULL_REST;
      show();
    } else if (phase === 'refreshing') {
      pull = current.onPull ? 0 : PULL_REST;
      settle();
    }
  };
  // The app's options as they change: `refreshing` starts and ends the spinning, whoever started the refresh.
  effect(() => {
    current = options($v(value));
    const now = current.refreshing;
    untrack(() => refreshingNow(now));
  });

  const top = () =>
    (
      scroller() ??
      ((list.ownerDocument.scrollingElement ?? list.ownerDocument.documentElement) as HTMLElement)
    ).scrollTop <= 0;
  const free = () => phase === 'idle' || phase === 'settling' || phase === 'pulling';

  // A finger: down at the top, then dragged down. The list's own listeners: a drag pulls only while the scroller stays at its top, and the
  // scroll the drag would make back up is the pull's while the pull is out.
  let startY: number | undefined;
  const onTouchStart = (event: TouchEvent) => {
    startY = event.touches.length === 1 && free() && top() ? event.touches[0]?.clientY : undefined;
  };
  const onTouchMove = (event: TouchEvent) => {
    if (startY === undefined || event.touches.length !== 1) return;
    const travel = (event.touches[0]?.clientY ?? startY) - startY;
    if (phase !== 'pulling') {
      if (travel <= 0 || !top()) {
        if (travel < 0) startY = undefined;
        return;
      }
      begin();
    }
    if (event.cancelable) event.preventDefault();
    move(travel);
  };
  const onTouchEnd = () => {
    startY = undefined;
    release();
  };
  // A trackpad: a scroll up that starts at the top is the pull (one that started further down, a fling's momentum reaching the top, never is),
  // ending once no wheel event comes for `WHEEL_END_MS`. A pinch (ctrl) is a zoom.
  let wheelTravel = 0;
  let wheelEnd: ReturnType<typeof setTimeout> | undefined;
  let gesture: 'pull' | 'scroll' | undefined;
  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey || (event.deltaX !== 0 && Math.abs(event.deltaX) > Math.abs(event.deltaY)))
      return;
    clearTimeout(wheelEnd);
    wheelEnd = setTimeout(() => {
      gesture = undefined;
      wheelTravel = 0;
      release();
    }, WHEEL_END_MS);
    if (gesture === undefined) gesture = event.deltaY < 0 && free() && top() ? 'pull' : 'scroll';
    if (gesture !== 'pull') return;
    wheelTravel = Math.max(0, wheelTravel - event.deltaY);
    if (phase !== 'pulling') {
      if (wheelTravel <= 0) return;
      begin();
    }
    if (event.cancelable) event.preventDefault();
    move(wheelTravel);
  };
  list.addEventListener('touchstart', onTouchStart, { passive: true });
  list.addEventListener('touchmove', onTouchMove, { passive: false });
  list.addEventListener('touchend', onTouchEnd, { passive: true });
  list.addEventListener('touchcancel', onTouchEnd, { passive: true });
  list.addEventListener('wheel', onWheel, { passive: false });
  onCleanup(() => {
    list.removeEventListener('touchstart', onTouchStart);
    list.removeEventListener('touchmove', onTouchMove);
    list.removeEventListener('touchend', onTouchEnd);
    list.removeEventListener('touchcancel', onTouchEnd);
    list.removeEventListener('wheel', onWheel);
    clearTimeout(wait);
    clearTimeout(wheelEnd);
    if (frame) globalThis.cancelAnimationFrame?.(frame);
    if (back) globalThis.cancelAnimationFrame?.(back);
    stretchTo(0);
    view?.stop();
  });
}
