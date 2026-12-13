// Concentric corners (Apple's concentric geometry; the kit's `src/concentric/geometry.ts`, whose formula this is and which a test holds it to): a view whose
// corner is `.concentric` takes the corners of the shape it sits in, less the room between them, so nested shapes keep one curve. The geometry is the
// views' declared values (`.corner`, `.padding`, `.border`, and a component's own shape), recorded as they are set: nothing is measured. A view with a
// corner of its own starts a shape; a view with padding or a border and no corner of its own passes the shape on, less its room.

import { concentric } from './tokens.generated';

/** A box's four edges or its four corners, in px. */
export interface Edges {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export interface Corners {
  topLeft: number;
  topRight: number;
  bottomRight: number;
  bottomLeft: number;
}

interface Shape {
  /** The box's own corners, `concentric` when it takes them from the shape it is in, none when it has none. */
  corners?: Corners | 'concentric';
  readonly pad: Edges;
  readonly border: Edges;
}

const SHAPES = new WeakMap<Element, Shape>();
const zero = (): Edges => ({ top: 0, right: 0, bottom: 0, left: 0 });
const shapeOf = (e: Element): Shape => {
  let s = SHAPES.get(e);
  if (!s) {
    s = { pad: zero(), border: zero() };
    SHAPES.set(e, s);
  }
  return s;
};

/** Circular corners subtract the smaller adjacent gap and clamp at zero (the kit's `resolveConcentricCorners`): the scale's `concentric`, a pill staying a pill. */
export function resolveCorners(corners: Corners, gap: Edges): Corners {
  const one = (radius: number, a: number, b: number) => concentric(radius, Math.min(a, b));
  return {
    topLeft: one(corners.topLeft, gap.top, gap.left),
    topRight: one(corners.topRight, gap.top, gap.right),
    bottomRight: one(corners.bottomRight, gap.bottom, gap.right),
    bottomLeft: one(corners.bottomLeft, gap.bottom, gap.left),
  };
}

const SIDE: Record<string, keyof Edges> = {
  top: 'top',
  bottom: 'bottom',
  left: 'left',
  right: 'right',
  'inline-start': 'left',
  'inline-end': 'right',
};
/** A length as px, or 0 when it is not one the geometry can add (a percentage, a variable). */
const pxOf = (len: string | undefined): number => {
  const m = /^(-?\d+(?:\.\d+)?)px$/.exec(len ?? '');
  return m ? Number(m[1]) : 0;
};

/** Records a box's padding or border on its sides (`edges` as `modifiers.ts` names them). */
export function recordEdges(
  e: Element,
  kind: 'pad' | 'border',
  sides: readonly string[],
  len: string | undefined,
): void {
  const s = shapeOf(e);
  for (const side of sides) {
    const key = SIDE[side];
    if (key) s[kind][key] = pxOf(len);
  }
}

/** Records a box's own corners (a radius in px, the same at every corner), `concentric`, or none. */
/** A box's corners as its `.corner` calls give them, corner by corner (`.corner(.xl).corner(.xs, .topTrailing)`), in px. */
export function recordCornerRadii(e: Element, corners: Corners): void {
  shapeOf(e).corners = corners;
}

export function recordCorners(e: Element, value: number | 'concentric' | undefined): void {
  const s = shapeOf(e);
  s.corners =
    value === undefined || value === 'concentric'
      ? value
      : { topLeft: value, topRight: value, bottomRight: value, bottomLeft: value };
}

/** The corners a `.concentric` box takes: the nearest shape around it, less the padding and borders between them; none when no shape is around it. */
export function concentricCorners(e: Element): Corners | undefined {
  const gap = zero();
  for (let up = e.parentElement; up; up = up.parentElement) {
    const s = SHAPES.get(up);
    if (!s) continue;
    gap.top += s.pad.top + s.border.top;
    gap.right += s.pad.right + s.border.right;
    gap.bottom += s.pad.bottom + s.border.bottom;
    gap.left += s.pad.left + s.border.left;
    if (s.corners === undefined) continue;
    const outer = s.corners === 'concentric' ? concentricCorners(up) : s.corners;
    return outer && resolveCorners(outer, gap);
  }
  return undefined;
}

/** The CSS of a box's corners. */
export const cornersCss = (c: Corners): Record<string, string> => ({
  'border-top-left-radius': `${c.topLeft}px`,
  'border-top-right-radius': `${c.topRight}px`,
  'border-bottom-right-radius': `${c.bottomRight}px`,
  'border-bottom-left-radius': `${c.bottomLeft}px`,
});

// A box is built before it is put in the page: its concentric corners are drawn once it is in, when the shapes around it are known. One observer
// watches the page while any box waits, and stops when none does.
const waiting = new Set<HTMLElement>();
let watcher: MutationObserver | undefined;
const draw = (e: HTMLElement) => {
  const c = concentricCorners(e);
  if (!c) return;
  for (const [k, v] of Object.entries(cornersCss(c))) e.style.setProperty(k, v);
};
const settle = () => {
  for (const e of waiting) {
    if (!e.isConnected) continue;
    waiting.delete(e);
    draw(e);
  }
  if (waiting.size === 0) {
    watcher?.disconnect();
    watcher = undefined;
  }
};

/** Draws a `.concentric` box's corners now if it is in the page, or as soon as it is. */
export function drawConcentric(e: HTMLElement): void {
  if (e.isConnected) {
    draw(e);
    return;
  }
  waiting.add(e);
  if (watcher || typeof MutationObserver === 'undefined') return;
  const doc = e.ownerDocument;
  watcher = new MutationObserver(settle);
  watcher.observe(doc.documentElement, { childList: true, subtree: true });
}
