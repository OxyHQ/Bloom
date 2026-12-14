// One toolbar that transforms. A screen draws its own top toolbar, and going from one screen to another changes the stack's front screen; the
// bar the person sees is not replaced but turns into the next one, as Apple's does: what both bars have stays and moves to its new place (a
// title, a button), what only one has leaves or arrives, and a group that gains or loses a member changes its width.
//
// The browser does it (View Transitions): it keeps a picture of each named part before and after the change and moves one into the other on the
// GPU, so the script measures nothing and animates nothing. What Bloom does is name the controls by what they are (a button by its `.id`, or its
// label), only for the length of the change, scoped to the stack that draws them so two panels of a Deck never share a name. A control that the
// other bar has not appears with its screen; the title and the rest of the bar change as the screen does (a title of another size is not stretched
// into the next one).

/** Where the controls are that keep their identity from one screen to the next: the two sides of the top toolbar and the screen's bottom toolbar. */
import { panelMotion } from './panel-layout';
import { MOVED } from './scroll-restoration';
import { motion } from './tokens.generated';
import {
  flipShared,
  nameAfter,
  nameBefore,
  playShared,
  recordOrigin,
  releaseShared,
  sharedAfter,
  sharedBefore,
  type SharedEnd,
  styleShared,
} from './shared-element';

const BARS = [
  'header.bl-top-toolbar .bl-top-toolbar-leading',
  'header.bl-top-toolbar .bl-top-toolbar-trailing',
  '.bl-screen-bottom-toolbar',
] as const;
const CONTROL = 'button, a, [role="button"]';

/**
 * What a control is, across screens: the `.id` its program gave it, else the label it is read by, else the text it shows, else the glyph it draws (the
 * same icon is the same control). A control with none of them has no identity to keep.
 */
function identity(control: HTMLElement): string {
  const given =
    control.dataset.blId || control.getAttribute('aria-label') || control.textContent?.trim();
  if (given) return given;
  const glyph = control.querySelector('svg path')?.getAttribute('d');
  return glyph ? `glyph-${glyph.length}-${glyph.slice(0, 48)}` : '';
}

/** A name the browser accepts (`<custom-ident>`): letters, digits, `-` and `_`. */
const ident = (text: string) => `bl-${text.replace(/[^A-Za-z0-9_-]/g, '_')}`;

let named: HTMLElement[] = [];

function release(): void {
  for (const part of named) part.style.viewTransitionName = '';
  named = [];
  releaseShared();
  globalThis.document?.documentElement.removeAttribute('data-bl-morphing');
}

/** Name toolbar controls once. A name two parts claim goes to the first. */
function nameToolbars(): void {
  const doc = globalThis.document;
  const used = new Set<string>();
  const give = (part: HTMLElement, name: string) => {
    const value = ident(name);
    if (used.has(value)) return;
    used.add(value);
    part.style.viewTransitionName = value;
    named.push(part);
  };
  for (const bar of doc.querySelectorAll<HTMLElement>(BARS.join(','))) {
    const scope = bar.closest<HTMLElement>('.bl-navigation-stack')?.dataset.navigation;
    // A bar outside a stack has no screen to turn into, and one of a screen the stack keeps out of sight (covered, a tab kept) is not the bar that turns.
    if (!scope || bar.closest('[hidden]')) continue;
    for (const control of bar.querySelectorAll<HTMLElement>(CONTROL)) {
      const key = identity(control);
      if (key) give(control, `${scope}:${key}`);
    }
    // The capsule a group of controls sits in is one thing from screen to screen, whoever is in it: the nth group of the side, so it grows or shrinks as members come and go.
    const side = bar.classList.contains('bl-top-toolbar-leading')
      ? 'leading'
      : bar.classList.contains('bl-top-toolbar-trailing')
        ? 'trailing'
        : 'bottom';
    bar
      .querySelectorAll<HTMLElement>('.bl-button-group')
      .forEach((group, nth) => give(group, `${scope}:${side}-group-${nth}`));
  }
}

/** Whether the person has asked for less motion: every change of screen is then at once. */
const reducedMotion = (): boolean =>
  globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/** Whether the page can show a change as a transformation, and the person has not asked for less motion. */
function canMorph(): boolean {
  const doc = globalThis.document;
  return (
    doc !== undefined &&
    typeof doc.startViewTransition === 'function' &&
    doc.visibilityState === 'visible' &&
    !reducedMotion()
  );
}

/** A shared view's move: the length and curve of every group of the change (`nodes.css`'s `::view-transition-group(*)`). */
const SHARED_MS = 280;
const SHARED_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)';
/** How long a change waits for the twin of the shared view pressed before it plays without it (the screen's code still arriving). */
const SHARED_WAIT = 300;

/**
 * The videos of the shared views of the screen that left that no view of the screen that comes took: still in their covered screen, they
 * pause as the screen's own do (`navigator.ts`'s cover left them playing while their twin might come).
 */
function pauseLeft(before: readonly SharedEnd[], pairs: readonly [SharedEnd, SharedEnd][]): void {
  for (const old of before) {
    const video = old.video;
    // A kept player belongs to the dock even when it has not moved there yet (navigator.ts's cover).
    if (
      !video ||
      video.paused ||
      video.hasAttribute('data-bl-kept') ||
      pairs.some(([, now]) => now.view.contains(video))
    )
      continue;
    if (old.view.contains(video) && old.view.closest('[hidden]')) video.pause();
  }
}

/** The control the change was pressed from: the target of the event being handled (a press calls `push` inside it). */
function pressedTarget(): Element | null {
  const target = (globalThis as { event?: Event }).event?.target;
  return typeof Element !== 'undefined' && target instanceof Element ? target : null;
}

/** The change applied with its shared views moved by FLIP (`shared-element.ts`): a browser with no View Transitions. */
function flipChange(update: () => void): void {
  const doc = globalThis.document;
  if (doc === undefined || reducedMotion() || doc.visibilityState !== 'visible') {
    update();
    return;
  }
  const before = sharedBefore(pressedTarget());
  update();
  if (before.length === 0) return;
  // After the flush the update scheduled (`reactive.ts`): the new screen is drawn.
  queueMicrotask(() => {
    const pairs = sharedAfter(before);
    flipShared(pairs, SHARED_MS, SHARED_EASING);
    for (const [old, now] of pairs) recordOrigin(old, now);
  });
}

/**
 * Applies `update` (what changes the screen in front) as a transformation of the toolbars. Without the browser's support, or with reduced motion,
 * the change is applied at once. The update is applied inside the transition, a frame after the call, and what it writes has drawn when it ends.
 */
let generation = 0;

export function morph(update: () => void): void {
  if (!canMorph()) {
    flipChange(update);
    return;
  }
  const doc = globalThis.document;
  const mine = ++generation;
  const layout = panelMotion;
  release();
  nameToolbars();
  // The views the screens share (`.sharedElement`): named on the screen that leaves now, paired on the one that comes in the update.
  const shared = sharedBefore(pressedTarget());
  nameBefore(shared);
  let pairs: ReturnType<typeof nameAfter> = [];
  doc.documentElement.setAttribute('data-bl-morphing', '');
  const transition = doc.startViewTransition(
    () =>
      new Promise<void>((done, fail) => {
        try {
          update();
        } catch (error) {
          fail(error);
          return;
        }
        // A write schedules one flush in a microtask (`reactive.ts`): the promise resolves after it, so the page has drawn the screen when the browser looks.
        // A shared view pressed may land on a screen still being drawn (its code arriving, a list laying out its rows): the browser holds
        // the old picture while the change waits for its twin, a frame at a time, never longer than `SHARED_WAIT`.
        const started = Date.now();
        const settle = () => {
          if (mine === generation) {
            if (
              shared.some((end) => end.pressed) &&
              sharedAfter(shared).length === 0 &&
              Date.now() - started < SHARED_WAIT
            ) {
              setTimeout(settle, 16);
              return;
            }
            release();
            doc.documentElement.setAttribute('data-bl-morphing', '');
            nameToolbars();
            pairs = nameAfter(shared);
            styleShared(pairs, shared);
            pauseLeft(shared, pairs);
            // A snapshot freezes the contents at one width. When a panel is
            // moving, let the browser lay out the live page through the change.
            if (layout !== panelMotion && !pairs.length) transition.skipTransition?.();
          }
          done();
        };
        // A panel declaration is resolved after its screen has joined the row.
        queueMicrotask(() => queueMicrotask(settle));
      }),
  );
  // A later change has taken the names over: it releases them itself.
  const finish = () => {
    if (mine === generation) release();
  };
  transition.updateCallbackDone.catch(() => {});
  transition.ready.then(
    () => {
      if (mine === generation) playShared(pairs, SHARED_MS, SHARED_EASING);
    },
    () => {},
  );
  transition.finished.then(finish, finish);
}

/**
 * Switching mode moves the same stack between a normal row and the fixed
 * column of a Deck. Use their declared widths, leaving the vertical scroll
 * host and the document's reading place alone.
 */
export function keepPanelFrame(stack: HTMLElement): () => void {
  let current: HTMLElement | null = null;
  let live = true;
  const width = (pane: HTMLElement) => pane.style.getPropertyValue('--bl-pw') || pane.style.width;
  const frame = (size: string) => ({ flexBasis: size, maxWidth: size });
  const settle = () => {
    if (!live || !stack.isConnected) return;
    const next = stack.closest<HTMLElement>(
      '[data-bl-id="app-shell-main"], .bl-deck-panel[data-deck-fixed]',
    );
    if (next === current) return;
    const previous = current;
    current = next;
    if (!next || !previous || !next.animate || reducedMotion()) return;
    const start = width(previous);
    const end = width(next);
    const timing = { ...motion.expand, fill: 'backwards' as const };
    if (start && end && start !== end) next.animate([frame(start), frame(end)], timing);
    const peers = next.parentElement?.querySelectorAll<HTMLElement>(
      ':scope > .bl-deck-panel:not([data-deck-fixed]), :scope > [data-bl-id="app-shell-context-column"]',
    );
    for (const peer of peers ?? []) {
      const size = width(peer);
      if (size) peer.animate([frame('0px'), frame(size)], timing);
    }
  };
  const moved = () => queueMicrotask(settle);
  moved();
  stack.addEventListener(MOVED, moved);
  return () => {
    live = false;
    stack.removeEventListener(MOVED, moved);
  };
}
