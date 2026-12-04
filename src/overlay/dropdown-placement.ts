/**
 * Placement arithmetic for a portaled dropdown surface — shared by the web
 * `Menu`, `ContextMenu`, `Select`, `Popover` and SUBMENU forks, which anchor
 * differently (a trigger's rect, a right-click point, a menu row) but need the
 * same fit / flip / clamp decision.
 *
 * BOTH AXES GO THROUGH ONE RESOLVER. `side` names the axis: `'bottom'`/`'top'`
 * make the surface fit-flip-clamp vertically and ALIGN horizontally, and
 * `'right'`/`'left'` (a submenu flying out beside its row) do the same thing
 * with the two axes swapped. They are not two code paths — the same pair of
 * helpers is called with the anchor's edges in the other order, which is the
 * whole reason a submenu did not need a second positioner with its own,
 * differently-wrong clamp.
 *
 * Internal: deliberately NOT re-exported from `overlay/index.ts`. The web forks
 * import it directly, the same way `dialog/SheetShell` is shared without
 * becoming public API.
 *
 * Kept as a pure function so the arithmetic is unit-testable on its own — the
 * DOM half (measuring the surface before positioning it) is the call site's
 * job and is verified in a browser.
 */

import { clamp } from '../styles/clamp';

/** Viewport-relative box the surface is anchored to. A right-click point is a zero-area anchor. */
export interface DropdownAnchor {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface DropdownPlacementInput {
  anchor: DropdownAnchor;
  /** The surface's size, measured at the width it will finally be laid out at. */
  size: { width: number; height: number };
  /**
   * The box the surface must stay inside, in the anchor's coordinate space: the
   * viewport, or — when the trigger lives in a panel the surface fits in — that
   * panel (`resolvePlacementBounds`).
   */
  bounds: DropdownAnchor;
  /** Gap left between the anchor and the surface on the vertical axis. */
  offset: number;
  /** Minimum distance kept from every edge of `bounds`. */
  gutter: number;
  /**
   * How the surface lines up with the anchor on the CROSS axis — the one `side`
   * does not name. `'start'` pins start-to-start (a menu opening rightward from
   * a click; a submenu whose first row lines up with its trigger), `'end'` pins
   * end-to-end (a trigger-anchored dropdown), `'center'` lines the two midpoints
   * up (a popover under its trigger).
   *
   * `'center'` is not a third special case in the arithmetic — all three pick a
   * preferred offset and then go through the same clamp, which is the whole
   * reason a popover can stop carrying its own positioner.
   */
  align: 'start' | 'end' | 'center';
  /**
   * Which side of the anchor the surface PREFERS, and therefore which axis is
   * the MAIN one. A dropdown always wants `'bottom'`; `Popover` lets its caller
   * ask for `'top'`; a submenu flies out to the `'right'` of its row.
   *
   * It is a preference, not a demand: whichever side is named, the surface flips
   * to the OPPOSITE one when the named side does not fit, and clamps when
   * neither does. All four values are symmetric, not four code paths — which is
   * what let `Popover` and then the submenu stop carrying their own positioners
   * along with their own (one-sided) clamps.
   */
  side: DropdownSide;
}

/** The four sides a surface can prefer. `'left'`/`'right'` make the main axis horizontal. */
export type DropdownSide = 'bottom' | 'top' | 'right' | 'left';

export interface DropdownPlacement {
  top: number;
  left: number;
}

/**
 * The MAIN axis: sit on the preferred side of the anchor when the surface fits
 * there, else flip to the other side, else clamp the preferred position into the
 * bounds.
 *
 * Written against a generic axis — `nearEdge`/`farEdge` are the anchor's
 * `top`/`bottom` for a vertical side and its `left`/`right` for a horizontal
 * one — so `'top'`, `'bottom'`, `'left'` and `'right'` are one implementation
 * rather than two that can drift apart.
 */
function resolveMainAxis({
  nearEdge,
  farEdge,
  extent,
  min,
  max,
  offset,
  gutter,
  prefersNear,
}: {
  nearEdge: number;
  farEdge: number;
  extent: number;
  /** The bounds' near and far edge on this axis. */
  min: number;
  max: number;
  offset: number;
  gutter: number;
  prefersNear: boolean;
}): number {
  const near = nearEdge - offset - extent;
  const far = farEdge + offset;

  const fitsNear = near >= min + gutter;
  const fitsFar = far + extent <= max - gutter;

  const preferred = prefersNear ? near : far;
  const fitsPreferred = prefersNear ? fitsNear : fitsFar;
  const alternative = prefersNear ? far : near;
  const fitsAlternative = prefersNear ? fitsFar : fitsNear;

  // The IME or a panned viewport can leave the trigger entirely outside the
  // visible bounds. Even a candidate with space on its far side must stay inside.
  const position = !fitsPreferred && fitsAlternative ? alternative : preferred;
  return clamp(position, min + gutter, max - gutter - extent);
}

/** The CROSS axis: align against the anchor, then clamp into the bounds. */
function resolveCrossAxis({
  startEdge,
  endEdge,
  extent,
  min,
  max,
  gutter,
  align,
}: {
  startEdge: number;
  endEdge: number;
  extent: number;
  min: number;
  max: number;
  gutter: number;
  align: 'start' | 'end' | 'center';
}): number {
  const preferred =
    align === 'end'
      ? endEdge - extent
      : align === 'center'
        ? (startEdge + endEdge) / 2 - extent / 2
        : startEdge;
  return clamp(preferred, min + gutter, max - gutter - extent);
}

/**
 * Which box a surface collides with: the PANEL its trigger lives in when the
 * surface fits there, else the viewport.
 *
 * A menu opened from a panel's edge used to hang over the neighbouring panel
 * though it fit in its own. The surface is still portaled to the document (an
 * `overflow` or stacking context in the panel cannot trap it) — only the box it
 * is fitted against changes. A surface larger than its panel falls back to the
 * viewport rather than being clipped or squeezed, and a panel scrolled partly
 * off-screen is intersected with the viewport first, so "fits" means fits in the
 * part of the panel the reader can see.
 */
export function resolvePlacementBounds({
  boundary,
  viewport,
  size,
  gutter,
}: {
  /** The enclosing panel's viewport-relative box, or `null` outside any panel. */
  boundary: DropdownAnchor | null;
  viewport: { width: number; height: number; left?: number; top?: number };
  size: { width: number; height: number };
  gutter: number;
}): DropdownAnchor {
  const { top = 0, left = 0 } = viewport;
  const screen = { top, left, right: left + viewport.width, bottom: top + viewport.height };
  if (!boundary) return screen;
  const visible = {
    top: Math.max(boundary.top, screen.top),
    left: Math.max(boundary.left, screen.left),
    right: Math.min(boundary.right, screen.right),
    bottom: Math.min(boundary.bottom, screen.bottom),
  };
  const fits =
    visible.right - visible.left >= size.width + gutter * 2 &&
    visible.bottom - visible.top >= size.height + gutter * 2;
  return fits ? visible : screen;
}

/**
 * Resolve the viewport-relative `top`/`left` for a dropdown surface.
 *
 * `side` picks which axis is which: a vertical side fit-flip-clamps the surface
 * top-to-bottom and aligns it left-to-right, a horizontal one does the reverse.
 */
export function resolveDropdownPlacement({
  anchor,
  size,
  bounds,
  offset,
  gutter,
  align,
  side,
}: DropdownPlacementInput): DropdownPlacement {
  const vertical = side === 'top' || side === 'bottom';

  const main = resolveMainAxis({
    nearEdge: vertical ? anchor.top : anchor.left,
    farEdge: vertical ? anchor.bottom : anchor.right,
    extent: vertical ? size.height : size.width,
    min: vertical ? bounds.top : bounds.left,
    max: vertical ? bounds.bottom : bounds.right,
    offset,
    gutter,
    prefersNear: side === 'top' || side === 'left',
  });

  const cross = resolveCrossAxis({
    startEdge: vertical ? anchor.left : anchor.top,
    endEdge: vertical ? anchor.right : anchor.bottom,
    extent: vertical ? size.width : size.height,
    min: vertical ? bounds.left : bounds.top,
    max: vertical ? bounds.right : bounds.bottom,
    gutter,
    align,
  });

  return vertical ? { top: main, left: cross } : { top: cross, left: main };
}
