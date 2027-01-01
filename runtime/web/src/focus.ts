// The D-pad's focus on the web (`docs/tv.mdx` §2), SwiftUI's names, as on Android: `.focusable()` a stop of the keyboard's focus,
// `.focusSection()` a group the focus comes back into where it left, `.defaultFocus()` where it starts, and the remote's keys
// (`.onMoveCommand`, `.onPlayPauseCommand`, `.onExitCommand`). The arrows' spatial moves between sections (a TV's browser) come later;
// until then Tab moves the focus, and the arrows are the views' that declare `.onMoveCommand`.

import { bind, element, type Node } from './core';
import type { BloomElement } from './nodes';
import { $v, callback, onCleanup, type Value } from './reactive';
import { tv } from './tokens.generated';

/** The four directions of `.onMoveCommand` (SwiftUI's `MoveCommandDirection`), by the arrow key that moves. */
export const MOVE_KEYS: Readonly<Record<string, 'up' | 'down' | 'left' | 'right'>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
};

/** The keys of `.onPlayPauseCommand`: a remote's play/pause and a keyboard's play and pause. */
export const PLAY_PAUSE_KEYS: ReadonlySet<string> = new Set([
  'MediaPlayPause',
  'MediaPlay',
  'MediaPause',
]);

/**
 * `.focusable()`: a stop of the keyboard's focus that is not a press. `.focusable(false)` takes the view out of the focus order and
 * keeps its press (`tabindex="-1"`), after the chain: a press written after it makes the view a stop first.
 */
export function m$focusable(node: Node, enabled?: Value<boolean | undefined>): BloomElement {
  const e = element(node);
  bind(enabled ?? true, (on) => {
    if (on === false) {
      e.tabIndex = -1;
      queueMicrotask(() => {
        if ($v(enabled ?? true) === false) e.tabIndex = -1;
      });
    } else if (!e.hasAttribute('tabindex') || e.tabIndex < 0) e.tabIndex = 0;
  });
  return e;
}

/** Whether `target`'s focus came from a key (`:focus-visible`), not a pointer; a browser without the selector counts every focus. */
function keyFocus(target: HTMLElement): boolean {
  try {
    return target.matches(':focus-visible');
  } catch {
    return true;
  }
}

/** The view each section's focus was last on. */
const lastFocused = new WeakMap<Element, HTMLElement>();

/**
 * `.focusSection()`: a group the focus enters as one. Coming back into it from outside returns to the view that had the focus when it
 * left; the first time, to its `.defaultFocus()` view. `.focusSection(false)` enters at its `.defaultFocus()` view every time (a TV's
 * rail, on the destination in front). A focus from a pointer is where it is.
 */
export function m$focusSection(node: Node, remembers?: Value<boolean | undefined>): BloomElement {
  const e = element(node);
  e.dataset.focusSection = '';
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target as HTMLElement;
    const from = event.relatedTarget as globalThis.Node | null;
    const entering = !from || !e.contains(from);
    if (entering && keyFocus(target)) {
      const left = $v(remembers ?? true) === false ? undefined : lastFocused.get(e);
      const back = left ?? e.querySelector<HTMLElement>('[data-default-focus]');
      if (back && back !== target && back.isConnected && e.contains(back)) {
        back.focus({ preventScroll: false });
        return;
      }
    }
    lastFocused.set(e, target);
  };
  e.addEventListener('focusin', onFocusIn);
  onCleanup(() => e.removeEventListener('focusin', onFocusIn));
  return e;
}

/**
 * `.defaultFocus()`: where the focus starts. In a `.focusSection()` it is where the section's first entry goes; elsewhere it takes the
 * focus once it is in the page, on a page no pointer drives (a TV's browser), so a desktop or a phone shows no focus they did not ask
 * for. `false` takes none.
 */
export function m$defaultFocus(node: Node, enabled?: Value<boolean | undefined>): BloomElement {
  const e = element(node);
  if ($v(enabled ?? true) === false) return e;
  e.dataset.defaultFocus = '';
  const win = e.ownerDocument.defaultView;
  const noPointer = win?.matchMedia?.('(pointer: none)').matches === true;
  if (!noPointer) return e;
  const raf = win?.requestAnimationFrame?.bind(win) ?? ((f: () => void) => setTimeout(f, 0));
  raf(() => {
    if (!e.isConnected || e.parentElement?.closest('[data-focus-section]')) return;
    const active = e.ownerDocument.activeElement;
    if (active && active !== e.ownerDocument.body) return;
    e.focus();
  });
  return e;
}

/** Where `.focusScrollAnchor()` holds the focused view: a third of the screen from the scroll's top, its middle, or its foot. */
export type FocusScrollAnchor = 'third' | 'center' | 'bottom';

/** The edge `scrollIntoView` aligns the focused view to, for each anchor (its room past that edge is the CSS's `scroll-margin`). */
const FOCUS_SCROLL_BLOCK: Readonly<Record<FocusScrollAnchor, ScrollLogicalPosition>> = {
  third: 'start',
  center: 'center',
  // The least scroll: the view going out at the foot is aligned to it, at the top to that, in view not at all (Android's `.bottom`).
  bottom: 'nearest',
};

/**
 * `.focusScrollAnchor(.bottom)` on a `ScrollView` or `ScrollArea`: a focus from a key (`:focus-visible`) on a view inside it is scrolled to
 * the anchor, after the browser's own scroll to it, in whatever scrolls it (the region, or the document around a screen's content).
 * Nothing here reads the layout: the browser aligns the view (`scrollIntoView`) and the CSS keeps its room from the edge
 * (`nodes.css`, `scroll-margin-block` from `--bl-focus-anchor-start` and `-end`): `third` its top `spec.tv.focusPivot` of the screen's
 * height down, `bottom` the least scroll (`nearest`) with `spec.tv.overscan` of it as room at either edge (Android's are shares of the
 * scroll's own length, the same on a page that fills the screen). A pointer's focus moves nothing.
 */
export function m$focusScrollAnchor(node: Node, anchor: Value<FocusScrollAnchor>): BloomElement {
  const e = element(node);
  bind(anchor, (at) => {
    e.dataset.focusScrollAnchor = String(at);
    e.style.setProperty(
      '--bl-focus-anchor-start',
      at === 'third'
        ? `${tv.focusPivot * 100}vh`
        : at === 'bottom'
          ? `${tv.overscan * 100}vh`
          : '0px',
    );
    e.style.setProperty(
      '--bl-focus-anchor-end',
      at === 'bottom' ? `${tv.overscan * 100}vh` : '0px',
    );
  });
  const onFocusIn = (event: FocusEvent) => {
    const target = event.target as HTMLElement;
    if (target === e || !keyFocus(target)) return;
    const block = FOCUS_SCROLL_BLOCK[$v(anchor)] ?? 'start';
    target.scrollIntoView?.({ block, inline: 'nearest' });
  };
  e.addEventListener('focusin', onFocusIn);
  onCleanup(() => e.removeEventListener('focusin', onFocusIn));
  return e;
}

/** A key heard while the focus is in the view: `run` says whether it was the view's (its default prevented, the key goes no further). */
function onKeys(node: Node, run: (event: KeyboardEvent) => boolean): BloomElement {
  const e = element(node);
  const listener = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing) return;
    if (!run(event)) return;
    event.preventDefault();
    event.stopPropagation();
  };
  e.addEventListener('keydown', listener);
  onCleanup(() => e.removeEventListener('keydown', listener));
  return e;
}

/** `.onMoveCommand { direction in … }`: an arrow key while the focus is in the view runs the closure with its direction. */
export function m$onMoveCommand(
  node: Node,
  action: ((direction: 'up' | 'down' | 'left' | 'right') => unknown) | null | undefined,
): BloomElement {
  const run = callback(action);
  return onKeys(node, (event) => {
    const direction = MOVE_KEYS[event.key];
    if (!direction || !run || event.altKey || event.ctrlKey || event.metaKey) return false;
    run(direction);
    return true;
  });
}

/** `.onPlayPauseCommand { … }`: a remote's play/pause while the focus is in the view. */
export function m$onPlayPauseCommand(
  node: Node,
  action: (() => unknown) | null | undefined,
): BloomElement {
  const run = callback(action);
  return onKeys(node, (event) => {
    if (!PLAY_PAUSE_KEYS.has(event.key) || !run) return false;
    run();
    return true;
  });
}

// Floating menus live in a portal. Focus in a menu (or its submenu) is
// still inside the opener for a row that shows its actions while focused.
const floatingFrom = new WeakMap<HTMLElement, HTMLElement>();

export function floatingFocus(panel: HTMLElement, trigger: HTMLElement | null): void {
  if (trigger) floatingFrom.set(panel, trigger);
  else floatingFrom.delete(panel);
}

// Follow only the panel currently holding focus. No listeners on the
// document, and no work on unrelated rows when the keyboard moves.
function focusPanel(view: HTMLElement, target: EventTarget | null): HTMLElement | null {
  let node = target instanceof Element ? target : null;
  let panel: HTMLElement | null = null;
  while (node) {
    if (node === view) return panel;
    const trigger = node instanceof HTMLElement && floatingFrom.get(node);
    if (trigger) {
      panel ??= node as HTMLElement;
      node = trigger;
    } else node = node.parentElement;
  }
  return null;
}

/**
 * `.onFocusChange { focused in … }`: whether the focus is in the view, on it or inside it, each time that changes (`focusin` and
 * `focusout`, which bubble; a move between two of its own views is no change).
 */
export function m$onFocusChange(
  node: Node,
  action: ((focused: boolean) => unknown) | null | undefined,
): BloomElement {
  const e = element(node);
  const run = callback(action);
  if (!run) return e;
  let inside = false;
  let focusedPanel: HTMLElement | null = null;
  const check = (event: FocusEvent) => {
    const target = event.relatedTarget;
    const local = event.type === 'focusin' || (target instanceof Node && e.contains(target));
    const panel = local ? null : focusPanel(e, target);
    if (focusedPanel !== panel) {
      focusedPanel?.removeEventListener('focusout', check);
      focusedPanel = panel;
      focusedPanel?.addEventListener('focusout', check);
    }
    const now = local || panel !== null;
    if (now === inside) return;
    inside = now;
    run(now);
  };
  e.addEventListener('focusin', check);
  e.addEventListener('focusout', check);
  onCleanup(() => {
    focusedPanel?.removeEventListener('focusout', check);
    e.removeEventListener('focusin', check);
    e.removeEventListener('focusout', check);
  });
  return e;
}

/** `.onExitCommand { … }`: Escape (a remote's Back on a TV's browser) while the focus is in the view. */
export function m$onExitCommand(
  node: Node,
  action: (() => unknown) | null | undefined,
): BloomElement {
  const run = callback(action);
  return onKeys(node, (event) => {
    if ((event.key !== 'Escape' && event.key !== 'GoBack' && event.key !== 'BrowserBack') || !run)
      return false;
    run();
    return true;
  });
}

/** A focus binding `[get, set]` (`.focused($on)`). */
export type FocusBinding = readonly [Value<boolean>, (focused: boolean) => unknown];

/**
 * `.focused($on)` on a view that is not a field (SwiftUI's `.focused`): whether the keyboard's focus is on the view or inside it, both
 * ways. The focus arriving or leaving writes the binding; setting it true focuses the view (its own element when it is a stop, else the
 * first stop inside it) once it is in the page; false moves nothing (the next view to take the focus takes it).
 */
export function focusedBinding(node: Node, binding: FocusBinding): BloomElement {
  const e = element(node);
  const [get, set] = binding;
  let has = false;
  const write = (now: boolean) => {
    if (now === has) return;
    has = now;
    if ($v(get) !== now) set(now);
  };
  const onIn = () => write(true);
  const onOut = (event: FocusEvent) =>
    write(event.relatedTarget instanceof Node && e.contains(event.relatedTarget));
  e.addEventListener('focusin', onIn);
  e.addEventListener('focusout', onOut);
  onCleanup(() => {
    e.removeEventListener('focusin', onIn);
    e.removeEventListener('focusout', onOut);
  });
  bind(get, (want) => {
    if (!want || has) return;
    const raf =
      e.ownerDocument.defaultView?.requestAnimationFrame?.bind(e.ownerDocument.defaultView) ??
      ((f: () => void) => setTimeout(f, 0));
    raf(() => {
      if (!e.isConnected || e.contains(e.ownerDocument.activeElement)) return;
      const target =
        e.tabIndex >= 0
          ? e
          : e.querySelector<HTMLElement>(
              'button, a[href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
            );
      target?.focus();
    });
  });
  return e;
}
