// The drop zones of a Deck (ADR 0008, F4): what a panel dragged over another shows, and which of four edges it would split. The numbers are the kit's
// (`Bloom/src/app-shell/panel-drop.ts`): a zone has three stages, `rest`, `grown` and `active`, each a share of the panel it is on; it waits just past the
// edge and slides in; the one the pointer is over grows to `active` and leans toward the pointer (`LEAN`); the one that was active stays active while the pointer
// is still over its larger box. The zones exist only while a drag is over a panel: nothing listens between drags.

import { el } from './core';

export type DropEdge = 'start' | 'end' | 'top' | 'bottom';
export type DropStage = 'rest' | 'grown' | 'active';

/** A stage as shares of the panel: `w` along the edge's normal (its depth), `h` along the edge (its length), `inset` from the edge. */
const STAGES: Readonly<Record<DropStage, { readonly w: number; readonly h: number; readonly inset: number }>> = {
  rest: { w: 0.1324, h: 0.383, inset: 0.025 },
  grown: { w: 0.215, h: 0.611, inset: 0.02 },
  active: { w: 0.241, h: 0.69, inset: 0.02 },
};
/** How far the active zone's centre moves toward the pointer, of the way there. */
const LEAN = 0.43;
/** A zone is never shallower than this, nor deeper (a tall panel's top zone would swallow it), in points. */
const DEPTH = [48, 160] as const;

export const DROP_LABELS: Readonly<Record<DropEdge, string>> = {
  start: 'Add left split',
  end: 'Add right split',
  top: 'Add top split',
  bottom: 'Add bottom split',
};

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const clamp = (v: number, low: number, high: number) => Math.min(high, Math.max(low, v));

/** The physical edge of a logical one (`start` is the left in a left-to-right page). */
export function physicalEdge(edge: DropEdge, rtl: boolean): 'left' | 'right' | 'top' | 'bottom' {
  if (edge === 'top' || edge === 'bottom') return edge;
  return (edge === 'start') !== rtl ? 'left' : 'right';
}

/** A zone's box inside a panel of `width` x `height`, at a stage, leaning toward `lean` (a point in the panel) when it is given. */
export function zoneBox(width: number, height: number, edge: DropEdge, stage: DropStage, rtl: boolean, lean?: { x: number; y: number }): Box {
  const s = STAGES[stage];
  const side = physicalEdge(edge, rtl);
  const vertical = side === 'top' || side === 'bottom';
  const span = vertical ? height : width;
  const along = vertical ? width : height;
  const depth = clamp(s.w * span, DEPTH[0], DEPTH[1]);
  const length = Math.min(along, s.h * along);
  const inset = s.inset * span;
  let start = (along - length) / 2;
  if (lean) {
    const toward = (vertical ? lean.x : lean.y) - along / 2;
    start = clamp(start + toward * LEAN, inset, along - length - inset);
  }
  const near = side === 'left' || side === 'top' ? inset : span - inset - depth;
  return vertical ? { left: start, top: near, width: length, height: depth } : { left: near, top: start, width: depth, height: length };
}

/** Which zone of a panel the pointer is on: the nearest centre of the four, `active` when it is over that one's box (the larger one while it was active already). */
export function resolveZone(
  width: number,
  height: number,
  point: { x: number; y: number },
  rtl: boolean,
  was?: DropEdge,
): { edge: DropEdge; active: boolean } {
  let best: DropEdge = 'start';
  let distance = Number.POSITIVE_INFINITY;
  for (const edge of ['start', 'end', 'top', 'bottom'] as const) {
    const b = zoneBox(width, height, edge, 'grown', rtl);
    const gap = Math.hypot(b.left + b.width / 2 - point.x, b.top + b.height / 2 - point.y);
    if (gap < distance) {
      distance = gap;
      best = edge;
    }
  }
  const box = zoneBox(width, height, best, best === was ? 'active' : 'grown', rtl);
  const inside = point.x >= box.left && point.x <= box.left + box.width && point.y >= box.top && point.y <= box.top + box.height;
  return { edge: best, active: inside };
}

/** The four zones on one panel, drawn while a drag is over it. */
export class DropZones {
  private readonly layer: HTMLElement;
  private readonly zones = new Map<DropEdge, HTMLElement>();
  /** The zone the pointer is on, when it is on one. */
  active: DropEdge | undefined;
  private near: DropEdge | undefined;

  readonly panel: HTMLElement;
  private readonly rtl: boolean;

  // Fields declared and assigned, not parameter properties: `bloom dev web` serves this file through an eraser that has none (`erasableSyntaxOnly`).
  constructor(panel: HTMLElement, rtl: boolean) {
    this.panel = panel;
    this.rtl = rtl;
    this.layer = el('div', 'bl-deck-zones');
    this.layer.setAttribute('aria-hidden', 'true');
    for (const edge of ['start', 'end', 'top', 'bottom'] as const) {
      const zone = el('div', 'bl-deck-zone');
      zone.dataset.edge = edge;
      zone.dataset.stage = 'enter';
      const label = el('span', 'bl-deck-zone-label');
      label.textContent = DROP_LABELS[edge];
      zone.appendChild(label);
      this.layer.appendChild(zone);
      this.zones.set(edge, zone);
    }
    panel.appendChild(this.layer);
    this.place(undefined, undefined);
    // The zones wait past the edge and slide in: the next frame is the first stage.
    requestAnimationFrame(() => this.place(undefined, undefined));
  }

  private place(near: DropEdge | undefined, point: { x: number; y: number } | undefined): void {
    const { width, height } = this.panel.getBoundingClientRect();
    for (const [edge, zone] of this.zones) {
      const stage: DropStage = edge === this.active ? 'active' : near ? 'grown' : 'rest';
      const box = zoneBox(width, height, edge, stage, this.rtl, edge === this.active ? point : undefined);
      zone.dataset.stage = stage;
      zone.style.cssText = `left:${box.left}px;top:${box.top}px;width:${box.width}px;height:${box.height}px`;
    }
  }

  /** The pointer is at `point` (client coordinates) over the panel. */
  update(point: { clientX: number; clientY: number }): void {
    const r = this.panel.getBoundingClientRect();
    const local = { x: point.clientX - r.left, y: point.clientY - r.top };
    const hit = resolveZone(r.width, r.height, local, getComputedStyle(this.panel).direction === 'rtl', this.active);
    this.near = hit.edge;
    this.active = hit.active ? hit.edge : undefined;
    this.place(this.near, local);
  }

  destroy(): void {
    this.layer.remove();
    this.active = undefined;
  }
}
