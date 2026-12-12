// Shared elements on the DOM: `.sharedElement(id)` marks a view as the same thing on two screens (a post's video in the feed and the
// player of its page, a picture and the picture it opens), and a change of screen moves it from where it was to where it is, as one
// view: its place, its size, its corner and its clip follow one curve, never a fade between two copies.
//
// The browser does it (View Transitions, `morph.ts`): for the length of the change each pair is named (`view-transition-name`) on both
// screens, the browser keeps a picture of the old one and a live picture of the new one and moves the group between their boxes on the
// compositor. The new picture is live, so a video playing in it plays on through the move. When the two ends show the very same node (a
// `<video>` element the player hands from the feed to the page, `video.ts`), the old picture is not drawn at all: the live one covers the
// group from the first frame, so there is no frozen frame, no poster and no cross-fade; otherwise the old picture fades out under the
// new one. The group's corner goes from the old view's to the new one's, and the picture is clipped to it.
//
// Where the browser has no View Transitions, the new view is moved and clipped from the old one's box (FLIP, Web Animations on the
// compositor); under reduced motion the screen changes at once.
//
// Which views pair: the one of the id on the screen that leaves (the one the press came from when there are several, else the one most
// in sight) and the one of the same id on the screen that comes (the one most in sight). Going back pairs the view the move came from.

import { $v, effect, onCleanup, type Value } from './reactive';

/** The views of each id, in the order they were drawn. */
const views = new Map<string, Set<HTMLElement>>();
/** Each view's id now. */
const ids = new WeakMap<HTMLElement, string>();
/** The view a move to a screen came from, by id: going back lands on it. */
const origins = new Map<string, WeakRef<HTMLElement>>();
/** The views named for the change under way, and the change's own names. */
let named: HTMLElement[] = [];

export const SHARED_ATTRIBUTE = 'data-bl-shared';

/** `.sharedElement(id)`: `view` is the one of `id` on its screen. */
export function registerSharedElement(view: HTMLElement, id: Value<string>): void {
  effect(() => {
    const key = $v(id);
    if (!key) return;
    let set = views.get(key);
    if (!set) {
      set = new Set();
      views.set(key, set);
    }
    set.add(view);
    ids.set(view, key);
    view.setAttribute(SHARED_ATTRIBUTE, key);
    onCleanup(() => {
      set.delete(view);
      if (!set.size) views.delete(key);
      if (ids.get(view) === key) ids.delete(view);
    });
  });
}

/** Whether `view` is drawn now: in the page, not in a screen kept out of sight, with a size, and in the window. */
function inSight(view: HTMLElement): number {
  if (!view.isConnected || view.closest('[hidden]')) return 0;
  const box = view.getBoundingClientRect();
  if (box.width <= 0 || box.height <= 0) return 0;
  const width = globalThis.innerWidth || box.right;
  const height = globalThis.innerHeight || box.bottom;
  const w = Math.min(box.right, width) - Math.max(box.left, 0);
  const h = Math.min(box.bottom, height) - Math.max(box.top, 0);
  return w > 0 && h > 0 ? w * h : 0;
}

/** The view of `id` in sight that pairs: `prefer` when it is in sight, else the one most in sight. */
function pick(id: string, prefer?: Element | null): HTMLElement | undefined {
  const set = views.get(id);
  if (!set) return;
  let best: HTMLElement | undefined;
  let area = 0;
  for (const view of set) {
    const seen = inSight(view);
    if (!seen) continue;
    if (prefer && (view === prefer || view.contains(prefer))) return view;
    if (seen > area) {
      area = seen;
      best = view;
    }
  }
  return best;
}

/** A rectangle on screen, in px. */
export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/**
 * Where a picture of `natural` size is drawn in `box` by `fit` (CSS's `object-fit`): `contain` whole inside it, `cover` filling it (past
 * its edges), `fill` stretched to it, `none` at its own size, `scale-down` the smaller of `none` and `contain`; centred.
 */
export function fittedFrame(
  box: Rect,
  natural: { width: number; height: number },
  fit: string,
): Rect {
  if (!(natural.width > 0 && natural.height > 0) || fit === 'fill') return box;
  const contain = Math.min(box.width / natural.width, box.height / natural.height);
  const scale =
    fit === 'cover'
      ? Math.max(box.width / natural.width, box.height / natural.height)
      : fit === 'none'
        ? 1
        : fit === 'scale-down'
          ? Math.min(1, contain)
          : contain;
  const width = natural.width * scale;
  const height = natural.height * scale;
  return {
    x: box.x + (box.width - width) / 2,
    y: box.y + (box.height - height) / 2,
    width,
    height,
  };
}

/**
 * One frame of a shared view's move: the view that comes drawn with its top-left corner at `left`, `top` and scaled by `scale`, clipped to
 * `clip` (on screen) at the corner `radius`.
 */
export interface SharedFrame {
  readonly left: number;
  readonly top: number;
  readonly scale: number;
  readonly clip: Rect;
  readonly radius: number;
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/**
 * The view of the box `to` at `t` of its move from the box `from` (0 where it leaves, 1 where it is). What moves is the picture: the media
 * the two views show (`fromContent` and `toContent`, where each one draws its frame, `fittedFrame`) goes from where the one that leaves drew
 * it to where the one that comes draws it, so a video shown whole in a feed's card (`contain`) and filling a reel (`cover`) changes its fit
 * on the same curve as its box, never at once. With no media on either end the view covers the box it leaves (its middle on the box's).
 * The clip goes from one box to the other, its corner from one corner to the other. Held to Kotlin's `sharedFlightFrame` (SharedFlight.kt).
 */
export function sharedFrame(
  from: Rect,
  to: Rect,
  fromContent: Rect | null,
  toContent: Rect | null,
  fromCorner: number,
  toCorner: number,
  t: number,
): SharedFrame {
  const p = Math.min(1, Math.max(0, t));
  let start: Rect;
  let end: Rect;
  if (fromContent && toContent && toContent.width > 0) {
    start = fromContent;
    end = toContent;
  } else {
    const cover = Math.max(from.width / to.width, from.height / to.height);
    const width = to.width * cover;
    const height = to.height * cover;
    start = {
      x: from.x + (from.width - width) / 2,
      y: from.y + (from.height - height) / 2,
      width,
      height,
    };
    end = to;
  }
  const x = mix(start.x, end.x, p);
  const y = mix(start.y, end.y, p);
  const scale = mix(start.width, end.width, p) / end.width;
  const clip = {
    x: mix(from.x, to.x, p),
    y: mix(from.y, to.y, p),
    width: mix(from.width, to.width, p),
    height: mix(from.height, to.height, p),
  };
  const radius = Math.min(mix(fromCorner, toCorner, p), Math.min(clip.width, clip.height) / 2);
  // `+ 0`: no negative zero at rest.
  return {
    left: x - (end.x - to.x) * scale + 0,
    top: y - (end.y - to.y) * scale + 0,
    scale,
    clip,
    radius,
  };
}

/** Where the media in `view` draws its frame (its largest `<video>` or `<img>` with a size), or none. */
function mediaContent(view: HTMLElement): Rect | null {
  let best: Rect | null = null;
  const media = [view, ...Array.from(view.querySelectorAll<HTMLElement>('video, img'))].filter(
    (e) => e instanceof HTMLVideoElement || e instanceof HTMLImageElement,
  );
  for (const element of media) {
    if (element.closest('[hidden]')) continue;
    const natural =
      element instanceof HTMLVideoElement
        ? { width: element.videoWidth, height: element.videoHeight }
        : {
            width: (element as HTMLImageElement).naturalWidth,
            height: (element as HTMLImageElement).naturalHeight,
          };
    const box = element.getBoundingClientRect();
    if (!(natural.width > 0 && box.width > 0 && box.height > 0)) continue;
    const frame = fittedFrame(box, natural, getComputedStyle(element).objectFit || 'fill');
    if (!best || frame.width * frame.height > best.width * best.height) best = frame;
  }
  return best;
}

/** What one end of a pair was as the change started: the view, its box, its corner, the video it showed and where its media drew. */
export interface SharedEnd {
  readonly id: string;
  readonly view: HTMLElement;
  readonly box: DOMRect;
  readonly corner: string;
  readonly video: HTMLVideoElement | null;
  readonly content: Rect | null;
  /** Whether the press that made the change came from it (a twin is expected on the screen that comes). */
  readonly pressed?: boolean;
}

function endOf(id: string, view: HTMLElement): SharedEnd {
  return {
    id,
    view,
    box: view.getBoundingClientRect(),
    corner: getComputedStyle(view).borderTopLeftRadius || '0px',
    video: view.querySelector('video'),
    content: mediaContent(view),
  };
}

/**
 * The shared views on the screen that leaves, read before the change, one per id: the one the press came from (`pressed`, a move to the
 * screen of what was pressed), and, for each id a move came from before, its view in sight (the way back). A view of an id nothing
 * pressed stays with its screen.
 */
export function sharedBefore(pressed?: Element | null): SharedEnd[] {
  const ends: SharedEnd[] = [];
  for (const [id, set] of views) {
    let view: HTMLElement | undefined;
    if (pressed) {
      for (const candidate of set)
        if ((candidate === pressed || candidate.contains(pressed)) && inSight(candidate))
          view = candidate;
    }
    if (view) {
      ends.push({ ...endOf(id, view), pressed: true });
      continue;
    }
    if (origins.has(id)) view = pick(id, origins.get(id)?.deref());
    if (view) ends.push(endOf(id, view));
  }
  return ends;
}

/** The pairs of the change: each view of the screen that comes whose id was on the screen that left (another view than it). */
export function sharedAfter(before: readonly SharedEnd[]): [SharedEnd, SharedEnd][] {
  const pairs: [SharedEnd, SharedEnd][] = [];
  for (const old of before) {
    const set = views.get(old.id);
    if (!set) continue;
    let best: HTMLElement | undefined;
    let area = 0;
    for (const view of set) {
      if (view === old.view) continue;
      const seen = inSight(view);
      if (seen > area) {
        area = seen;
        best = view;
      }
    }
    if (best) pairs.push([old, endOf(old.id, best)]);
  }
  return pairs;
}

/** A name the browser takes (`<custom-ident>`). */
const nameOf = (id: string) => `bl-shared-${id.replace(/[^A-Za-z0-9_-]/g, '_')}`;

/** The views of the change named on the screen that leaves (before the change). */
export function nameBefore(ends: readonly SharedEnd[]): void {
  releaseShared();
  for (const end of ends) {
    end.view.style.viewTransitionName = nameOf(end.id);
    named.push(end.view);
  }
}

/**
 * The views of the change named on the screen that comes, in place of the ones that left: only a pair moves, and an id with no view on
 * the new screen leaves no picture of its own behind (it goes with its screen).
 */
export function nameAfter(before: readonly SharedEnd[]): [SharedEnd, SharedEnd][] {
  for (const view of named) view.style.viewTransitionName = '';
  named = [];
  const pairs = sharedAfter(before);
  for (const [old, now] of pairs) {
    now.view.style.viewTransitionName = nameOf(now.id);
    named.push(now.view);
    recordOrigin(old, now);
  }
  return pairs;
}

/** Going back lands on the view a move came from; once it has, the way back is done. */
export function recordOrigin(old: SharedEnd, now: SharedEnd): void {
  if (origins.get(old.id)?.deref() === now.view) origins.delete(old.id);
  else origins.set(old.id, new WeakRef(old.view));
}

/** The names of the change let go (it ended, or a later one took over). */
export function releaseShared(): void {
  for (const view of named) view.style.viewTransitionName = '';
  named = [];
  sheet?.remove();
}

/** Whether `view` is in (or is) a view the change under way moves: its own movement is the browser's then (`video.ts`'s hand-over). */
export function inSharedMove(view: Element): boolean {
  return named.some((shared) => shared === view || shared.contains(view));
}

/** Whether the two ends show the same node: the old picture is that node's, the new one live, and only the new one is drawn. */
export const sameContent = (old: SharedEnd, now: SharedEnd): boolean =>
  old.video !== null && now.view.contains(old.video);

/** The rules of the change's pictures, for its length. */
let sheet: HTMLStyleElement | null = null;

/**
 * How each pair is drawn as the browser takes its pictures: its group clipped (to the corner `playShared` moves), both pictures covering
 * the group as it changes shape, and, when both ends are the same node, the new picture opaque from the first frame and the old one not
 * drawn (no cross-fade of a frozen frame under a live one). Written in the change's update, before the browser builds the pictures.
 */
export function styleShared(
  pairs: readonly [SharedEnd, SharedEnd][],
  before: readonly SharedEnd[] = [],
): void {
  const doc = globalThis.document;
  if (!doc) return;
  let css = '';
  // A view named on the screen that left with no view on the one that comes goes with its screen, at once, as the screen's picture does.
  for (const old of before) {
    if (pairs.some(([o]) => o.id === old.id)) continue;
    css += `::view-transition-old(${nameOf(old.id)}) { animation: none; opacity: 0; }\n`;
  }
  for (const [old, now] of pairs) {
    const name = nameOf(now.id);
    const fit = 'width: 100%; height: 100%; object-fit: cover;';
    // The new picture is placed in its group by `playShared` (its media on the old one's), drawn as it is.
    const placed =
      'position: absolute; inset: auto; left: 0; top: 0; width: 100%; height: 100%; object-fit: fill;';
    css += `::view-transition-group(${name}) { overflow: clip; border-radius: ${now.corner}; }\n`;
    if (sameContent(old, now)) {
      css += `::view-transition-new(${name}) { animation: none; opacity: 1; ${placed} }\n`;
      css += `::view-transition-old(${name}) { animation: none; opacity: 0; ${fit} }\n`;
    } else {
      css += `::view-transition-new(${name}) { ${placed} }\n`;
      css += `::view-transition-old(${name}) { ${fit} }\n`;
    }
  }
  if (!css) return;
  sheet ??= doc.createElement('style');
  sheet.setAttribute('data-bl-shared-style', '');
  sheet.textContent = css;
  if (!sheet.isConnected) doc.head.appendChild(sheet);
}

/** The group's corner, from the old view's to the new one's, once the browser has the pictures (`transition.ready`). */
export function playShared(
  pairs: readonly [SharedEnd, SharedEnd][],
  duration: number,
  easing: string,
): void {
  const doc = globalThis.document?.documentElement;
  if (!doc || typeof doc.animate !== 'function') return;
  for (const [old, now] of pairs) {
    const name = nameOf(now.id);
    try {
      if (old.corner !== now.corner)
        doc.animate(
          { borderRadius: [old.corner, now.corner] },
          { duration, easing, pseudoElement: `::view-transition-group(${name})` },
        );
      // The new picture in its group: at the start its media lies on the old one's (a video whole in its card, then filling its reel),
      // at the end it is the group. Both ends are linear in the group's progress, so two keyframes on its curve are exact.
      const first = sharedFrame(old.box, now.box, old.content, now.content, 0, 0, 0);
      doc.animate(
        [
          {
            left: `${first.left - first.clip.x}px`,
            top: `${first.top - first.clip.y}px`,
            width: `${now.box.width * first.scale}px`,
            height: `${now.box.height * first.scale}px`,
          },
          { left: '0px', top: '0px', width: `${now.box.width}px`, height: `${now.box.height}px` },
        ],
        { duration, easing, pseudoElement: `::view-transition-new(${name})` },
      );
    } catch {
      // A browser with no animation of the pseudo-elements: the browser's own move plays.
    }
  }
}

/**
 * The pair moved without View Transitions (FLIP): the new view starts with its media on the old one's (`sharedFrame`), clipped to the old
 * box at its corner, and opens to its own, on the compositor. The frames are sampled along the move, so the clip and the picture stay on
 * one curve; nothing is measured after it starts.
 */
export function flipShared(
  pairs: readonly [SharedEnd, SharedEnd][],
  duration: number,
  easing: string,
): void {
  const STEPS = 10;
  for (const [old, now] of pairs) {
    const to = now.view.getBoundingClientRect();
    if (to.width <= 0 || to.height <= 0 || typeof now.view.animate !== 'function') continue;
    const fromCorner = Number.parseFloat(old.corner) || 0;
    const toCorner = Number.parseFloat(now.corner) || 0;
    const frames: Keyframe[] = [];
    for (let k = 0; k <= STEPS; k++) {
      const f = sharedFrame(old.box, to, old.content, now.content, fromCorner, toCorner, k / STEPS);
      const insetTop = (f.clip.y - f.top) / f.scale;
      const insetLeft = (f.clip.x - f.left) / f.scale;
      const insetBottom = to.height - (f.clip.y + f.clip.height - f.top) / f.scale;
      const insetRight = to.width - (f.clip.x + f.clip.width - f.left) / f.scale;
      frames.push({
        offset: k / STEPS,
        transformOrigin: '0 0',
        transform:
          k === STEPS
            ? 'none'
            : `translate(${f.left - to.left}px, ${f.top - to.top}px) scale(${f.scale})`,
        clipPath: `inset(${insetTop}px ${insetRight}px ${insetBottom}px ${insetLeft}px round ${f.radius / f.scale}px)`,
      });
    }
    now.view.animate(frames, { duration, easing });
  }
}
