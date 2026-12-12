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

/** What one end of a pair was as the change started: the view, its box, its corner and the video it showed. */
export interface SharedEnd {
  readonly id: string;
  readonly view: HTMLElement;
  readonly box: DOMRect;
  readonly corner: string;
  readonly video: HTMLVideoElement | null;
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
    css += `::view-transition-group(${name}) { overflow: clip; border-radius: ${now.corner}; }\n`;
    if (sameContent(old, now)) {
      css += `::view-transition-new(${name}) { animation: none; opacity: 1; ${fit} }\n`;
      css += `::view-transition-old(${name}) { animation: none; opacity: 0; ${fit} }\n`;
    } else {
      css += `::view-transition-new(${name}), ::view-transition-old(${name}) { ${fit} }\n`;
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
    if (old.corner === now.corner) continue;
    try {
      doc.animate(
        { borderRadius: [old.corner, now.corner] },
        { duration, easing, pseudoElement: `::view-transition-group(${nameOf(now.id)})` },
      );
    } catch {
      // A browser with no animation of the pseudo-elements: the corner is the new view's.
    }
  }
}

/**
 * The pair moved without View Transitions (FLIP): the new view starts on the old one's box (moved and scaled about its middle to cover it,
 * clipped to it at its corner) and opens to its own, on the compositor. One animation per pair; nothing is measured after it starts.
 */
export function flipShared(
  pairs: readonly [SharedEnd, SharedEnd][],
  duration: number,
  easing: string,
): void {
  for (const [old, now] of pairs) {
    const to = now.view.getBoundingClientRect();
    if (to.width <= 0 || to.height <= 0 || typeof now.view.animate !== 'function') continue;
    const from = old.box;
    const cover = Math.max(from.width / to.width, from.height / to.height);
    const dx = from.left + from.width / 2 - (to.left + to.width / 2);
    const dy = from.top + from.height / 2 - (to.top + to.height / 2);
    const insetX = Math.max(0, (to.width - from.width / cover) / 2);
    const insetY = Math.max(0, (to.height - from.height / cover) / 2);
    const corner = Number.parseFloat(old.corner) / cover || 0;
    now.view.animate(
      [
        {
          transform: `translate(${dx}px, ${dy}px) scale(${cover})`,
          clipPath: `inset(${insetY}px ${insetX}px round ${corner}px)`,
        },
        { transform: 'none', clipPath: `inset(0px 0px round ${now.corner})` },
      ],
      { duration, easing },
    );
  }
}
