// An anchored surface on the DOM (ADR 0004): Bloom's web `FloatingPanel`
// (`floating/FloatingPanel.tsx`) without React, the panel a select's list (`listbox.ts`) and a menu
// (`menu.ts`) open in.
//
// - **The panel** is the floating material in the menu palette's fill (`menu-palette.ts`), a 16px
//   corner, 6px of padding, at least its anchor's width and never under the family's floor. A panel that
//   grows out of its trigger (a menu's, a select's: the morph) sits where the trigger is: its corner on the
//   trigger's matching corner (top-trailing for a trigger on the end half of the window, top-leading on the
//   start half), growing towards the window's middle, and over the trigger's bottom corner, growing up,
//   only when it does not fit below (`placeFromTrigger`). Without the morph (`morph: false`, a press on the
//   anchor kept) it is 4px under its anchor (`DEFAULT_SIDE_OFFSET`), above when it does not fit below. It is
//   clamped 8px inside the viewport, or at the trigger's own edge when that is closer.
// - **Stacking.** Inside an open modal the panel is part of the modal's layer (outside it, the page
//   under a modal is inert), above the modal's own parts. Outside one it is a surface of its own: a
//   rank in Bloom's overlay registry, in Bloom's portal root in a React app, so it paints above
//   every surface open now.
// - **Dismissal**: nothing is laid over the page. A press outside the panel (a `pointerdown` in the capture
//   phase on the document, as `FloatingPanel`'s non-modal path does it) closes it, and the click that
//   completes that press is swallowed, so it goes no further (the press that closes a menu activates
//   nothing behind it, its trigger included, and a menu inside a dialog cannot dismiss the dialog with
//   the same press). Only the innermost open panel closes. Escape closes this panel alone (a menu inside
//   a dialog keeps the dialog), never during an IME composition; Tab closes it and hands focus back to
//   its trigger. Focus inside the panel goes back to the trigger when it closes.
// - **Scrolling is never the panel's.** An anchored surface is not modal: no layer over the page catches the
//   wheel or a touch, no `inert`, no lock on the body (a dialog's, `overlay.ts`). What is under the panel
//   scrolls as it would without it, in the document, in a panel's column or in a sheet alike, and the panel
//   stays attached to its anchor: it is placed again, once a frame, as anything scrolls or the viewport
//   changes (`observeViewportChanges` in Bloom's `FloatingPanel`; the original never closes on scroll). A touch
//   that starts on the page is a press outside, which closes it, and the scroll goes on.
// - **Submenus** (`beside`): a panel of their own, beside the row that opens them and the menu that row is in (`placeBeside`), growing out
//   of the row as a menu grows out of its trigger, stacked over it as the innermost panel (Escape closes it alone, level by level).
// - **Motion**: the panel is one surface that goes from its trigger's rectangle and corner to its own (`surfaceMorph`
//   of the Compose runtime): one interpolation of the box, a critically damped feel over 340ms to open and 300ms to
//   close, the trigger fading in place over the first third (under the surface), the rows entering over `0.45..0.85` of
//   the way (and leaving first on close). Closing, it takes no presses. With reduced motion, or `morph: false`, it is
//   150ms `ease-out` between the resting panel and `opacity 0, scale .95, blur 2px`, from the side it opens on.

import { doc } from './core';
import { floatingFocus } from './focus';
import { floatingPanels as open } from './floating-stack';
import { GlyphMetaCheckpano } from './glyphs';
import {
  acquireRank,
  containingLayer,
  followPortalPalette,
  mountSurface,
  unmountSurface,
  rankZ,
  releaseRank,
} from './overlay';

/** What opening a panel needs. */
export interface FloatingOptions {
  /** What the panel is placed against. */
  readonly anchor: HTMLElement;
  /** Where focus goes back to (Tab, a close with focus inside): the trigger's control. */
  readonly trigger: HTMLElement;
  /** The panel, built by its family: `bl-floating` and its own class. */
  readonly panel: HTMLElement;
  /** The family's width floor (`MENU_WIDTH`). */
  readonly minWidth: number;
  /** Asks the owner to close the panel (it calls `close` on what this returns). */
  readonly dismiss: () => void;
  /** Controlled menus also release their presentation when the surrounding modal goes away. */
  readonly closeWithOwner?: (dismissed: boolean) => void;
  /** Opens as one surface from the anchor's rectangle (the default); `false` is the plain fade. */
  readonly morph?: boolean;
  /**
   * A hover card's presentation (`hover-card.ts`): a card beside its trigger, not a list under it. It has no layer over the page
   * (nothing catches the wheel or a touch), it is placed once, as it opens, on `side` of the anchor (flipped when it does not fit,
   * clamped inside the viewport), at its own width, and it is closed, never moved, when the page scrolls or the viewport changes: it
   * is `dismiss`ed. A press outside it closes it and goes on to what it was aimed at. Tab leaves the card where it is, and there is
   * no morph.
   */
  readonly hover?: HoverPlacement;
  /**
   * A popover's presentation (`popover.ts`, `.popover($open, Popover { … })`): a panel against `side` of its anchor, flipped when it does not
   * fit, clamped inside the viewport, as wide as the anchor unless `matchWidth` is false, placed again once a frame while anything scrolls
   * or the viewport changes, as a menu is. It never takes focus from where it is (a text field keeps typing under it): Tab goes where it
   * goes, a press outside closes it and goes on to what it was aimed at, a press on the anchor leaves it open, and there is no morph.
   */
  readonly anchored?: AnchoredPlacement;
  /**
   * A press on the anchor closes the panel and goes on to what it was aimed at (a breadcrumb item's hover menu: the item keeps its own
   * press). Elsewhere a press outside a menu is swallowed as always.
   */
  readonly anchorPresses?: boolean;
  /**
   * A submenu's presentation (`menu.ts`): a panel of its own beside its row (`anchor`) and the menu it is in (`panel`), on the end side
   * of it, on the start side when it does not fit there (`placeBeside`), growing out of the row. A press in the menu it is in closes it
   * alone and goes on (another row is pressed); a press outside both swallows the click and closes every level (`outside`).
   */
  readonly beside?: BesidePlacement;
}

/** Where a submenu goes: beside its row, against the menu the row is in. */
export interface BesidePlacement {
  /** The panel of the menu its row is in. */
  readonly panel: HTMLElement;
  /** A press outside both panels: every level closes. */
  readonly outside: () => void;
}

/** A submenu's box beside its row: its top-left, and the side of the menu it is on. */
export interface SidePlacement {
  readonly left: number;
  readonly top: number;
  readonly side: 'end' | 'start';
}

/** The room between a menu and its submenu. */
const BESIDE_GAP = 4;
/** A menu's padding (`floating.css`): a submenu's first row sits level with the row that opened it. */
const PANEL_PAD = 6;

/**
 * Where a submenu `w` by `h` goes beside `row` of the menu `menu` in a `vw` by `vh` viewport: past the menu's end edge (its right, or its
 * left in a right-to-left page), else past its start edge, `BESIDE_GAP` away, its first row level with `row` (clamped `GUTTER` inside the
 * viewport, so it grows up when it would run off the bottom). None when it fits on neither side: the menu then shows it in place of its own
 * rows (`menu.ts`).
 */
export function placeBeside(
  row: { top: number },
  menu: { left: number; right: number },
  w: number,
  h: number,
  vw: number,
  vh: number,
  rtl = false,
): SidePlacement | null {
  const after = menu.right + BESIDE_GAP;
  const before = menu.left - BESIDE_GAP - w;
  const fitsAfter = after + w <= vw - GUTTER;
  const fitsBefore = before >= GUTTER;
  const end = rtl ? fitsBefore : fitsAfter;
  const start = rtl ? fitsAfter : fitsBefore;
  if (!end && !start) return null;
  const left = end === !rtl ? after : before;
  const top = Math.min(Math.max(row.top - PANEL_PAD, GUTTER), Math.max(GUTTER, vh - GUTTER - h));
  return { left, top, side: end ? 'end' : 'start' };
}

/** Where a popover goes against its anchor. */
export interface AnchoredPlacement extends HoverPlacement {
  /** The panel is as wide as its anchor (the default). */
  readonly matchWidth: boolean;
}

/** Where a card goes against its anchor. */
export interface HoverPlacement {
  readonly side: 'top' | 'bottom';
  readonly align: 'start' | 'center' | 'end';
  /** The gap between the anchor and the card. */
  readonly offset: number;
  /** The card's shift along the anchor's edge. */
  readonly alignOffset: number;
}

/** An open panel. */
export interface Floating {
  /** Places it again against its anchor (its content changed size). */
  place(): void;
  /**
   * Its content changes (`change`: a submenu's rows in place of the menu's, and back): it is placed again by the same rules, so it still
   * fits the window, and a panel that morphs goes from its box before the change to its box after it on the morph's curve, never a jump.
   */
  refit(change?: () => void): void;
  /** Return focus to the trigger and remove the panel before starting a new screen. */
  close(afterExit?: () => void): void;
  /**
   * A card only (`hover`): the same panel, placed against `anchor` now (another trigger of the same card), sliding there from where it
   * was (`REANCHOR_MS`, its transform alone; at once under reduced motion). Nothing in it is built again.
   */
  reanchor(anchor: HTMLElement, trigger: HTMLElement): void;
}

/** `DEFAULT_SIDE_OFFSET`: the gap between the anchor and its panel. */
const OFFSET = 4;
/** `VIEWPORT_GUTTER`: how close to the viewport's edge a surface may sit. */
const GUTTER = 8;
/** `MENU_MOTION_DURATION`. */
const EXIT_MS = 150;
/** The morph's durations (`GlassMotion`'s surface spring: 0.34 s to open, 0.30 s to close). */
const MORPH_OPEN_MS = 340;
const MORPH_CLOSE_MS = 300;
const MORPH_EASE = 'cubic-bezier(0.2, 0.9, 0.2, 1)';
/** A card moving to another trigger of its own (`reanchor`). */
const REANCHOR_MS = 180;

/** The rows' own progress along the way: they enter over `0.45..0.85` and, closing, are gone by the time the surface is half back. */
function rowsKeyframes(opening: boolean, opacity = opening ? 0 : 1): Keyframe[] {
  return opening
    ? [
        { opacity, offset: 0 },
        { opacity, offset: 0.45 },
        { opacity: 1, offset: 0.85 },
        { opacity: 1, offset: 1 },
      ]
    : [
        { opacity, offset: 0 },
        { opacity: 0, offset: 0.4 },
        { opacity: 0, offset: 1 },
      ];
}

/** The part that gives way to a surface. A segment shares its capsule with its neighbours, an
 * independent button keeps its own body. The interactive trigger still owns focus and dismissal. */
function morphSource(trigger: HTMLElement): HTMLElement {
  const group = trigger.closest<HTMLElement>('.bl-button-group, .bl-toolbar-group');
  return group && !group.classList.contains('bl-group-separated') ? group : trigger;
}

/** The trigger's corner, which the surface starts from. */
function cornerOf(trigger: HTMLElement): string {
  const radius = parseFloat(globalThis.getComputedStyle?.(trigger).borderTopLeftRadius ?? '') || 8;
  const box = trigger.getBoundingClientRect();
  // A pill's or a circle's corner (9999px) is half its shortest side.
  return `${Math.min(radius, Math.min(box.width, box.height) / 2)}px`;
}

const SVG_NS = 'http://www.w3.org/2000/svg';

/** Bloom's check at `ROW_ICON_SIZE` (16px), in the ink around it. */
export function checkMark(): SVGSVGElement {
  const s = doc().createElementNS(SVG_NS, 'svg');
  s.setAttribute('width', '16');
  s.setAttribute('height', '16');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = doc().createElementNS(SVG_NS, 'path');
  p.setAttribute('d', GlyphMetaCheckpano);
  p.setAttribute('fill', 'currentColor');
  s.appendChild(p);
  return s;
}

/** A card's box against its anchor, in the viewport's coordinates: its left edge, and the edge it hangs from. */
export interface CardPlacement {
  readonly left: number;
  /** The card's side of the anchor: it is under it (`top` is set) or over it (`bottom` is set). */
  readonly side: 'top' | 'bottom';
  /** `side === 'bottom'`: the card's top edge. */
  readonly top?: number;
  /** `side === 'top'`: the distance from the viewport's bottom edge to the card's bottom edge. */
  readonly bottom?: number;
  /** Where along the card's width the anchor's centre is, for its entrance to grow from there. */
  readonly originX: number;
}

/**
 * Where a card `w` by `h` goes against `anchor` in a `vw` by `vh` viewport: on the preferred side when it fits there, else on the
 * other when it fits, else on the side with more room; aligned to the anchor's start, centre or end and clamped `GUTTER` inside
 * the viewport. A card over its anchor hangs from its bottom edge, so one that grows after it opens (its data arrived) grows
 * away from the anchor, never over it.
 */
export function placeCard(
  anchor: { left: number; right: number; top: number; bottom: number },
  w: number,
  h: number,
  vw: number,
  vh: number,
  at: HoverPlacement,
): CardPlacement {
  const fitsBelow = anchor.bottom + at.offset + h <= vh - GUTTER;
  const fitsAbove = anchor.top - at.offset - h >= GUTTER;
  const moreAbove = anchor.top > vh - anchor.bottom;
  const over =
    at.side === 'top'
      ? fitsAbove || (!fitsBelow && moreAbove)
      : !fitsBelow && (fitsAbove || moreAbove);
  const base =
    at.align === 'start'
      ? anchor.left
      : at.align === 'end'
        ? anchor.right - w
        : (anchor.left + anchor.right) / 2 - w / 2;
  const left = Math.min(Math.max(base + at.alignOffset, GUTTER), Math.max(GUTTER, vw - GUTTER - w));
  const originX = (anchor.left + anchor.right) / 2 - left;
  if (over) {
    const bottom = Math.min(vh - anchor.top + at.offset, Math.max(GUTTER, vh - GUTTER - h));
    return { left, side: 'top', bottom: Math.max(GUTTER, bottom), originX };
  }
  const top = Math.min(
    Math.max(anchor.bottom + at.offset, GUTTER),
    Math.max(GUTTER, vh - GUTTER - h),
  );
  return { left, side: 'bottom', top, originX };
}

/** Where a panel that grows out of its trigger sits: its top-left, and the corner it shares with the trigger. */
export interface TriggerPlacement {
  readonly left: number;
  readonly top: number;
  readonly corner: 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
}

/**
 * Where a panel `w` by `h` that grows out of `trigger` goes in a `vw` by `vh` viewport: its corner on the trigger's matching corner, so
 * the surface starts as the trigger and grows towards the window's middle. Horizontally the trigger's half of the window decides (a
 * trigger on the end half shares its right edge, on the start half its left edge); vertically it grows down from the trigger's top, and
 * up from its bottom only when it does not fit below (and fits above, or has more room there). Clamped `GUTTER` inside the viewport, or at
 * the trigger's own edge when that is closer to the window's.
 */
export function placeFromTrigger(
  trigger: { left: number; right: number; top: number; bottom: number },
  w: number,
  h: number,
  vw: number,
  vh: number,
): TriggerPlacement {
  const right = (trigger.left + trigger.right) / 2 > vw / 2;
  const minLeft = Math.min(GUTTER, Math.max(0, trigger.left));
  const maxRight = Math.max(vw - GUTTER, Math.min(vw, trigger.right));
  const left = Math.min(
    Math.max(right ? trigger.right - w : trigger.left, minLeft),
    Math.max(minLeft, maxRight - w),
  );
  const minTop = Math.min(GUTTER, Math.max(0, trigger.top));
  const maxBottom = Math.max(vh - GUTTER, Math.min(vh, trigger.bottom));
  const fitsDown = trigger.top + h <= maxBottom;
  const fitsUp = trigger.bottom - h >= minTop;
  const down = fitsDown || (!fitsUp && maxBottom - trigger.top >= trigger.bottom - minTop);
  const top = Math.min(
    Math.max(down ? trigger.top : trigger.bottom - h, minTop),
    Math.max(minTop, maxBottom - h),
  );
  return { left, top, corner: `${down ? 'top' : 'bottom'}-${right ? 'right' : 'left'}` };
}

type MorphFrame = { box: Keyframe; rows: number; source: number };

/** Reopening cancels the old exit and resumes from what is actually on screen. */
const exits = new WeakMap<HTMLElement, () => MorphFrame | undefined>();

/**
 * The click that completes the press being dispatched (a `pointerdown`) is swallowed: it reaches nothing. A press that never clicks (a touch that
 * turned into a scroll) leaves the guard until the next press or key, which is a new gesture.
 */
function swallowClickOf(): void {
  const target = doc();
  const release = () => {
    target.removeEventListener('click', swallow, true);
    target.removeEventListener('pointerdown', release, true);
    target.removeEventListener('keydown', release, true);
  };
  const swallow = (event: Event) => {
    event.stopPropagation();
    event.preventDefault();
    release();
  };
  // Added during the press's own dispatch, so they take the events that come after it.
  target.addEventListener('click', swallow, true);
  target.addEventListener('pointerdown', release, true);
  target.addEventListener('keydown', release, true);
}

/** Panels that keep their presses to themselves (`keepsPresses`), once each. */
const pressesKept = new WeakSet<HTMLElement>();
/**
 * A panel is mounted in the view that gives its trigger its theme (`mountSurface`), which may be pressable content: a post card in its
 * author's colours. A press in the panel is the panel's: its click goes no further up than the panel, so it presses nothing it sits in
 * (an own post's ⋯ → "Move to lane" opened the post, and the menu left with the page). Keys still bubble: Escape and Tab are the
 * document's (`onKey`).
 */
function keepsPresses(panel: HTMLElement): void {
  if (pressesKept.has(panel)) return;
  pressesKept.add(panel);
  panel.addEventListener('click', (event) => event.stopPropagation());
}

/** Opens `o.panel` under `o.anchor`. */
export function openFloating(o: FloatingOptions): Floating {
  const { panel } = o;
  keepsPresses(panel);
  // A card's anchor and trigger move when another trigger of the same card takes it (`reanchor`).
  let anchor = o.anchor;
  let trigger = o.trigger;
  const resume = exits.get(panel)?.();
  exits.delete(panel);
  panel.classList.remove('bl-floating-out', 'bl-floating-morph');
  panel.style.pointerEvents = '';
  const owner = containingLayer(anchor);
  const modal = owner?.root;
  const closeWithOwner = o.closeWithOwner ?? o.dismiss;
  owner?.children.add(closeWithOwner);
  const rank = modal ? undefined : acquireRank();
  const z = String(rank === undefined ? 2 : rankZ(rank));
  const card = o.hover;
  const anchored = o.anchored;
  const beside = o.beside;
  let releasePalette: (() => void) | undefined;
  panel.style.zIndex = z;
  if (!modal) releasePalette = followPortalPalette(anchor, panel);
  mountSurface(panel, anchor, modal);
  floatingFocus(panel, trigger);

  // A menu or a select grows out of its trigger and sits where it is; a panel whose anchor keeps its presses stays clear of it.
  const grows = o.morph !== false && !card && !anchored && !o.anchorPresses;
  // The same body supplies placement, the morph's two endpoints and the fade. Cards and submenus
  // keep their own positioning contract. A card can also change its anchor while open.
  const source = grows && !beside ? morphSource(trigger) : trigger;
  const bounds = () => (source === o.trigger ? anchor : source).getBoundingClientRect();
  const measure = () => ({ width: panel.offsetWidth, height: panel.offsetHeight });
  const place = () => {
    const a = bounds();
    const vw = doc().documentElement.clientWidth;
    const vh = doc().documentElement.clientHeight;
    panel.style.maxHeight = `${Math.max(0, vh - GUTTER * 2)}px`;
    if (card) {
      // A card is as wide as its content, whatever its anchor is.
      panel.style.minWidth = `${o.minWidth}px`;
      const at = placeCard(a, panel.offsetWidth, panel.offsetHeight, vw, vh, card);
      panel.style.left = `${at.left}px`;
      panel.style.top = at.top === undefined ? '' : `${at.top}px`;
      panel.style.bottom = at.bottom === undefined ? '' : `${at.bottom}px`;
      panel.style.transformOrigin = `${at.originX}px ${at.side === 'bottom' ? 'top' : 'bottom'}`;
      return;
    }
    if (anchored) {
      if (anchored.matchWidth) panel.style.width = `${a.width}px`;
      panel.style.minWidth = `${o.minWidth}px`;
      const at = placeCard(a, panel.offsetWidth, panel.offsetHeight, vw, vh, anchored);
      panel.style.left = `${at.left}px`;
      panel.style.top = at.top === undefined ? '' : `${at.top}px`;
      panel.style.bottom = at.bottom === undefined ? '' : `${at.bottom}px`;
      panel.style.transformOrigin = `${at.originX}px ${at.side === 'bottom' ? 'top' : 'bottom'}`;
      return;
    }
    // Share the menu's measured size with its opening or refit animation. Reading
    // it again after writing left and top would force another layout.
    panel.style.minWidth = `${beside ? o.minWidth : Math.max(o.minWidth, a.width)}px`;
    const size = measure();
    const { width: w, height: h } = size;
    if (beside) {
      // Beside its row and the menu it is in, growing out of the row; in place of the menu's rows when it fits on neither side.
      const m = beside.panel.getBoundingClientRect();
      const rtl = globalThis.getComputedStyle?.(beside.panel).direction === 'rtl';
      const at = placeBeside(a, m, w, h, vw, vh, rtl);
      const left = at?.left ?? Math.max(GUTTER, m.left);
      panel.style.left = `${left}px`;
      panel.style.top = `${at?.top ?? Math.max(GUTTER, a.top - PANEL_PAD)}px`;
      panel.style.transformOrigin = `${(at?.side === 'start') !== rtl ? 'right' : 'left'} top`;
      return size;
    }
    if (grows) {
      // It grows out of its trigger: where the trigger is, its corner on the trigger's.
      const at = placeFromTrigger(a, w, h, vw, vh);
      panel.style.left = `${at.left}px`;
      panel.style.top = `${at.top}px`;
      panel.style.transformOrigin = at.corner.replace('-', ' ');
      return size;
    }
    const below = a.bottom + OFFSET;
    const above = a.top - OFFSET - h;
    // Below when it fits; above when only that fits; else the side with more room, clamped.
    let top = below;
    let side = 'bottom';
    if (below + h > vh - GUTTER) {
      if (above >= GUTTER || a.top > vh - a.bottom) {
        top = above;
        side = 'top';
      }
    }
    top = Math.min(Math.max(top, GUTTER), Math.max(GUTTER, vh - GUTTER - h));
    const left = Math.min(Math.max(a.left, GUTTER), Math.max(GUTTER, vw - GUTTER - w));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.transformOrigin = side === 'bottom' ? 'top left' : 'bottom left';
  };
  const initialSize = place();
  const reduced = grows && globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const morphs = grows && typeof panel.animate === 'function' && !reduced;
  const effects: Animation[] = [];
  const stop = () => {
    for (const effect of effects) effect.cancel();
    effects.length = 0;
    panel.style.overflow = '';
  };
  const contents = () =>
    panel.querySelector<HTMLElement>('.bl-menu-list, .bl-listbox-list, .bl-menu-level');
  // Read before cancelling. Otherwise a quick reversal measures the resting box,
  // briefly shows all its rows and leaves the previous trigger fade in charge.
  const interrupt = (): MorphFrame | undefined => {
    const box = effects[0];
    let frame: MorphFrame | undefined;
    if (box?.playState === 'running' || box?.pending) {
      const bounds = panel.getBoundingClientRect();
      const rows = contents();
      frame = {
        box: {
          left: `${bounds.left}px`,
          top: `${bounds.top}px`,
          width: `${bounds.width}px`,
          height: `${bounds.height}px`,
          minWidth: '0px',
          borderRadius: globalThis.getComputedStyle(panel).borderTopLeftRadius,
        },
        rows: rows ? Number(globalThis.getComputedStyle(rows).opacity) : 0,
        source: Number(globalThis.getComputedStyle(source).opacity),
      };
    }
    stop();
    return frame;
  };
  /** The box goes from the trigger's to the panel's (or back), the rows and the trigger fade on their own schedules. */
  const morph = (opening: boolean, start?: MorphFrame) => {
    // The trigger where it is now (closing after a scroll goes back into it, not where it was).
    const triggerBox = bounds();
    const size = opening && initialSize ? initialSize : measure();
    // `minWidth` goes with the box: the panel's floor would keep it as wide as a menu from the first frame.
    const to = {
      left: panel.style.left,
      top: panel.style.top,
      width: `${size.width}px`,
      height: `${size.height}px`,
      minWidth: panel.style.minWidth,
    };
    const from = {
      left: `${triggerBox.left}px`,
      top: `${triggerBox.top}px`,
      width: `${triggerBox.width}px`,
      height: `${triggerBox.height}px`,
      minWidth: '0px',
    };
    const panelCorner = globalThis.getComputedStyle(panel).borderTopLeftRadius;
    const frames: Keyframe[] = [
      { ...from, borderRadius: cornerOf(source) },
      { ...to, borderRadius: panelCorner },
    ];
    if (!opening) frames.reverse();
    if (start) frames[0] = start.box;
    panel.style.overflow = 'hidden';
    const duration = opening ? MORPH_OPEN_MS : MORPH_CLOSE_MS;
    const fill = opening ? 'none' : 'forwards';
    const box = panel.animate(frames, {
      duration,
      fill,
      easing: MORPH_EASE,
    });
    effects.push(box);
    const rows = contents();
    if (rows)
      effects.push(
        rows.animate(rowsKeyframes(opening, start?.rows), {
          duration,
          fill,
          easing: 'linear',
        }),
      );
    // A submenu's row stays in the menu it is in: only a menu's own trigger gives way to it.
    if (beside) return box;
    const fade: KeyframeAnimationOptions = {
      duration: duration / 3,
      delay: opening ? 0 : (duration * 2) / 3,
      fill: 'both',
      easing: opening ? 'ease-out' : 'ease-in',
    };
    const opacity = start?.source ?? (opening ? 1 : 0);
    effects.push(source.animate([{ opacity }, { opacity: opening ? 0 : 1 }], fade));
    // Uncover the returning icons gradually. Fade the two glass layers alone:
    // fading the panel itself would break their backdrop blur.
    if (typeof KeyframeEffect !== 'undefined' && 'pseudoElement' in KeyframeEffect.prototype) {
      for (const pseudoElement of ['::before', '::after']) {
        effects.push(
          panel.animate([{ opacity: 1 - opacity }, { opacity: opening ? 1 : 0 }], {
            ...fade,
            pseudoElement,
          }),
        );
      }
    }
    return box;
  };
  if (morphs) {
    panel.classList.add('bl-floating-morph');
    panel.classList.add('bl-floating-in');
    morph(true, resume)
      .finished.then(() => {
        if (!closed) panel.style.overflow = '';
      })
      .catch(() => {});
  } else panel.classList.add('bl-floating-in');

  // Escape and Tab close this panel alone, wherever focus is (in the panel, or still on the trigger
  // after a press opened it): on the document, before the window's listeners that would dismiss a
  // dialog under it or move focus inside it, which a prevented key leaves alone. Tab leaves focus
  // on the trigger.
  const onKey = (event: KeyboardEvent) => {
    if (event.defaultPrevented || open[open.length - 1] !== panel) return;
    if (event.key === 'Tab' && !card && !anchored) {
      event.preventDefault();
      o.dismiss();
      trigger.focus({ preventScroll: true });
      return;
    }
    if (event.key !== 'Escape' || event.isComposing || event.keyCode === 229) return;
    event.preventDefault();
    o.dismiss();
  };
  open.push(panel);
  doc().addEventListener('keydown', onKey);

  let closed = false;
  // A press outside the panel closes the innermost one. A menu's click goes no further (the press that closes a menu activates nothing
  // behind it); a card's does: the avatar a card opened from is pressed, and goes where it goes.
  const onPressOutside = (event: Event) => {
    if (open[open.length - 1] !== panel || panel.contains(event.target as Node | null)) return;
    // A submenu: a press in the menu it is in closes it alone and goes on (to another row); one outside both closes every level.
    if (beside) {
      if (beside.panel.contains(event.target as Node | null)) {
        o.dismiss();
        return;
      }
      swallowClickOf();
      beside.outside();
      return;
    }
    // A popover's anchor is where its owner works (the text a suggestion list hangs from): a press there leaves it open.
    if (anchored && anchor.contains(event.target as Node | null)) return;
    const onAnchor = o.anchorPresses === true && anchor.contains(event.target as Node | null);
    if (!card && !anchored && !onAnchor) swallowClickOf();
    o.dismiss();
  };
  doc().addEventListener('pointerdown', onPressOutside, true);

  // A menu is placed again once a frame while anything scrolls (a scroller's events come several a frame) or the viewport changes; a
  // scroll inside the panel (its own list) moves nothing it is placed against. A card is placed once, as it opens: a scroll anywhere
  // but in the card, or a resize, closes it instead.
  let frame = 0;
  const onLayout = (event?: Event) => {
    if (event?.type === 'scroll' && panel.contains((event.target as Node | null) ?? null)) return;
    if (card) {
      o.dismiss();
      return;
    }
    if (frame !== 0) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      if (!closed) place();
    });
  };
  globalThis.addEventListener('resize', onLayout);
  globalThis.addEventListener('scroll', onLayout, true);

  const close = (afterExit?: () => void) => {
    if (closed) return;
    closed = true;
    owner?.children.delete(closeWithOwner);
    releasePalette?.();
    if (rank !== undefined) releaseRank(rank);
    doc().removeEventListener('keydown', onKey);
    doc().removeEventListener('pointerdown', onPressOutside, true);
    open.splice(open.indexOf(panel), 1);
    cancelAnimationFrame(frame);
    globalThis.removeEventListener('resize', onLayout);
    globalThis.removeEventListener('scroll', onLayout, true);
    if (panel.contains(doc().activeElement)) trigger.focus({ preventScroll: true });
    floatingFocus(panel, null);
    panel.classList.remove('bl-floating-in');
    panel.classList.add('bl-floating-out');
    panel.style.pointerEvents = 'none';
    const finish = () => {
      exits.delete(panel);
      if (morphs) stop();
      panel.classList.remove('bl-floating-morph');
      unmountSurface(panel);
      afterExit?.();
    };
    if (morphs) {
      const returning = morph(false, interrupt());
      // The animation clock can lag wall time. Keep the surface collapsed
      // through its last frame, then remove it before changing screens.
      const done = () => {
        if (exits.get(panel) === interrupt) finish();
      };
      exits.set(panel, interrupt);
      void returning.finished.then(done, done);
    } else if (afterExit || reduced) {
      finish();
    } else {
      const timer = setTimeout(finish, EXIT_MS);
      exits.set(panel, () => {
        clearTimeout(timer);
        return undefined;
      });
    }
  };
  let slide: Animation | undefined;
  const reanchor = (next: HTMLElement, nextTrigger: HTMLElement) => {
    if (closed || !card || next === anchor) return;
    const from = panel.getBoundingClientRect();
    slide?.cancel();
    anchor = next;
    trigger = nextTrigger;
    releasePalette?.();
    if (!modal) releasePalette = followPortalPalette(anchor, panel);
    mountSurface(panel, anchor, modal);
    floatingFocus(panel, trigger);
    place();
    const to = panel.getBoundingClientRect();
    const dx = from.left - to.left;
    const dy = from.top - to.top;
    if (
      (dx === 0 && dy === 0) ||
      typeof panel.animate !== 'function' ||
      globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    )
      return;
    // From where it was to where it is: the transform alone, so nothing under it is laid out again.
    slide = panel.animate(
      [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'translate(0, 0)' }],
      { duration: REANCHOR_MS, easing: 'ease-out' },
    );
  };
  const refit = (change?: () => void) => {
    const before = panel.getBoundingClientRect();
    change?.();
    if (closed) return;
    const size = place();
    if (!morphs || !size) return;
    const after = {
      left: panel.style.left,
      top: panel.style.top,
      width: `${size.width}px`,
      height: `${size.height}px`,
    };
    const from = {
      left: `${before.left}px`,
      top: `${before.top}px`,
      width: `${before.width}px`,
      height: `${before.height}px`,
    };
    if (Object.entries(after).every(([k, v]) => from[k as keyof typeof from] === v)) return;
    panel.style.overflow = 'hidden';
    panel
      .animate([from, after], { duration: MORPH_OPEN_MS, easing: MORPH_EASE })
      .finished.then(() => {
        if (!closed) panel.style.overflow = '';
      })
      .catch(() => {});
  };
  return { place, refit, close, reanchor };
}
