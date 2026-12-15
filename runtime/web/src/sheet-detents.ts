// A bottom sheet's detents (`.presentationDetents([.medium, .large, .fraction(0.3), .height(240)], selection: $detent)`, SwiftUI's):
// the heights the sheet rests at, the one it rests at now, and the room its content has there.
//
// The panel is as tall as its tallest detent (`--bl-sheet-track`) and rests lower by a transform (`--bl-sheet-y`, a registered,
// non-inherited property, so a drag's frame restyles the panel alone): a drag moves it with no layout. The content's room is the
// part on screen: the panel pads its foot by what is below the window (`--bl-sheet-hidden`), written once when a rest is chosen,
// never during a drag, so a list keeps its foot (a composer) on screen at every detent. The heights are read from the root (the
// window, above the keyboard) when the sheet opens and when the window or the keyboard changes it, never in a gesture.

import { $v, untrack, type Value } from './reactive';

/** The standard library's `PresentationDetent`: `medium`, `large`, `fraction` (a share of the window) or `height` (points). */
export interface PresentationDetent {
  readonly kind: string;
  readonly value: number;
}

/** `.presentationDetents(…, selection: $detent)`'s named arguments. */
export interface DetentOptions {
  readonly selection?: readonly [
    Value<PresentationDetent | null | undefined>,
    (detent: PresentationDetent) => void,
  ];
}

/** What the sheet's drag reads of its rests ([installSheetDrag]'s `rests`). */
export interface SheetRests {
  /** The heights the sheet rests at, ascending, in pixels. */
  heights(): readonly number[];
  /** The one it rests at now. */
  index(): number;
  /** The panel's height: the tallest rest. */
  track(): number;
  /** Rests at `heights()[index]`: moved there (animated unless `instant`), its content's room fitted, the selection written. */
  settle(index: number, instant?: boolean): void;
}

export interface SheetDetents extends SheetRests {
  /** The sheet is open (its root is in the window): its heights are read and it rests at the selection, before it is painted. */
  open(): void;
  /** The app wrote the selection or the list while the sheet is open: it rests at the selection (animated), at the new heights. */
  update(): void;
  dispose(): void;
}

/** Two detents are the same one (Swift's `==` of the struct). */
export function sameDetent(
  a: PresentationDetent | null | undefined,
  b: PresentationDetent | null | undefined,
) {
  return !!a && !!b && a.kind === b.kind && a.value === b.value;
}

/** The height of `detent` in a window `window` tall whose sheet has `large` of room, in pixels. */
export function detentHeight(detent: PresentationDetent, window: number, large: number): number {
  const height =
    detent.kind === 'large'
      ? large
      : detent.kind === 'height'
        ? detent.value
        : detent.kind === 'medium'
          ? window * 0.5
          : window * detent.value;
  return Math.round(Math.min(large, Math.max(0, Number.isFinite(height) ? height : large)));
}

/** The keyboard over the window's foot, in pixels (the visual viewport's, as `keyboard-overlay.ts` reads it). */
export function keyboardInset(win: Window): number {
  const viewport = win.visualViewport;
  return viewport
    ? Math.max(0, Math.round(win.innerHeight - viewport.height - viewport.offsetTop))
    : 0;
}

/** Both a BottomSheet and a Dialog presented from the bottom keep their foot above
 * the keyboard. The viewport can pan without resizing when focus moves. */
export function observeSheetKeyboard(root: HTMLElement): () => void {
  const win = root.ownerDocument.defaultView;
  const viewport = win?.visualViewport;
  const update = () => {
    if (win) root.style.setProperty('--bl-sheet-keyboard', `${keyboardInset(win)}px`);
  };
  update();
  viewport?.addEventListener('resize', update);
  viewport?.addEventListener('scroll', update);
  return () => {
    viewport?.removeEventListener('resize', update);
    viewport?.removeEventListener('scroll', update);
    root.style.removeProperty('--bl-sheet-keyboard');
  };
}

/**
 * The detents of the sheet whose root is `root` and panel `panel`: each a `PresentationDetent`, the heights they make ascending (two
 * of one height are one rest), the selection both ways.
 */
export function sheetDetents(
  root: HTMLElement,
  panel: HTMLElement,
  detents: () => readonly PresentationDetent[],
  options: () => DetentOptions | undefined,
): SheetDetents {
  const win = root.ownerDocument.defaultView!;
  /** Each rest's height, ascending, and the detent it is (the first given of that height). */
  let rests: { height: number; detent: PresentationDetent }[] = [];
  let at = 0;
  let opened = false;
  let resize: ResizeObserver | undefined;

  function measure() {
    const style = win.getComputedStyle(root);
    const window = root.clientHeight - (Number.parseFloat(style.paddingBottom) || 0);
    const large = window - (Number.parseFloat(style.paddingTop) || 0);
    const byHeight = new Map<number, PresentationDetent>();
    for (const detent of detents()) {
      const height = detentHeight(detent, window, large);
      if (height > 0 && !byHeight.has(height)) byHeight.set(height, detent);
    }
    if (byHeight.size === 0) byHeight.set(large, { kind: 'large', value: 1 });
    rests = [...byHeight]
      .sort((a, b) => a[0] - b[0])
      .map(([height, detent]) => ({ height, detent }));
  }

  /** The rest the selection names, else the smallest. */
  function selected(): number {
    const selection = untrack(() => $v(options()?.selection?.[0]));
    const found = rests.findIndex((r) => sameDetent(r.detent, selection));
    return found < 0 ? 0 : found;
  }

  function apply(instant: boolean) {
    const track = rests[rests.length - 1]?.height ?? 0;
    const rest = rests[at]?.height ?? track;
    if (instant) panel.dataset.instant = '';
    root.style.setProperty('--bl-sheet-track', `${track}px`);
    root.style.setProperty('--bl-sheet-hidden', `${track - rest}px`);
    panel.style.setProperty('--bl-sheet-y', `${track - rest}px`);
    // The content scrolls only at the tallest rest: below it a vertical drag anywhere moves the sheet (`dialog.css`).
    root.classList.toggle('bl-sheet-below-top', at < rests.length - 1);
    root.dataset.detent = String(at);
    if (instant) win.requestAnimationFrame(() => delete panel.dataset.instant);
  }

  function settle(index: number, instant = false) {
    at = Math.max(0, Math.min(rests.length - 1, index));
    apply(instant);
    const detent = rests[at]?.detent;
    const selection = options()?.selection;
    if (
      detent &&
      selection &&
      !sameDetent(
        untrack(() => $v(selection[0])),
        detent,
      )
    )
      selection[1](detent);
  }

  /** The window or the keyboard changed the room: the same detent at its new height, with no motion. */
  function remeasure() {
    if (!opened) return;
    const detent = rests[at]?.detent;
    measure();
    const found = rests.findIndex((r) => sameDetent(r.detent, detent));
    at = found < 0 ? Math.min(at, rests.length - 1) : found;
    apply(true);
  }

  return {
    heights: () => rests.map((r) => r.height),
    index: () => at,
    track: () => rests[rests.length - 1]?.height ?? 0,
    settle,
    open() {
      opened = true;
      root.classList.add('bl-sheet-detents');
      measure();
      at = selected();
      apply(true);
      if (typeof ResizeObserver !== 'undefined' && !resize) {
        resize = new ResizeObserver(remeasure);
        resize.observe(root);
      }
    },
    update() {
      if (!opened) return;
      measure();
      const next = selected();
      if (next === at && root.dataset.detent === String(at)) return apply(true);
      at = next;
      apply(false);
    },
    dispose() {
      opened = false;
      resize?.disconnect();
      resize = undefined;
    },
  };
}
