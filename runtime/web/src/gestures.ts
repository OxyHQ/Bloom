// Two generic pieces of the DOM runtime: a press told as it goes down and comes up (`.onPressingChanged`), and a layer placed by
// a fraction of its stack (`.layerAlignment(x:y:)`).
//
// `.onPressingChanged { pressing in … }` (SwiftUI's `onLongPressGesture(…, onPressingChanged:)`): `true` when the primary
// pointer goes down on the view, `false` when it comes up, is cancelled (the browser took the touch for a scroll), or the view
// goes away while it is down. The view's own press (`.onPress`, `.onLongPress`) is untouched: a hold that pauses a story and a tap
// that steps it are one view. Held on a touch screen, the view selects no text and opens no callout.
//
// `.layerAlignment(x: 0.3, y: 0.7)`: in a ZStack the layer fills the stack and its view sits at that fraction of it, the view's
// own point at the same fractions meeting it (a bias alignment: 0 the leading or top edge, 1 the trailing or bottom one), so it
// never leaves the stack. It is flow: a grid whose free room is split by the fractions (`x fr auto (1 - x) fr`), no offset and
// nothing measured. The layer takes no press of its own (only its view does), so what is under it still takes the rest.

import { bind, el, insert, type Node } from './core';
import type { BloomElement } from './nodes';
import { $v, onCleanup, type Value } from './reactive';

/** The element a chain's node is; anything else (a view's nodes) wrapped in a column. */
function element(node: Node): BloomElement {
  if (node instanceof HTMLElement || node instanceof SVGElement) return node as BloomElement;
  const e: BloomElement = el('div', 'bl-v');
  insert(e, node);
  return e;
}

/** `.onPressingChanged { pressing in … }`: told `true` as the primary pointer goes down on the view and `false` as it is let go. */
export function m$onPressingChanged(
  node: Node,
  action: Value<((pressing: boolean) => unknown) | undefined | null>,
): BloomElement {
  const e = element(node);
  const doc = e.ownerDocument;
  let pointer: number | undefined;
  const tell = (pressing: boolean) => {
    const run = $v(action);
    if (run) void run(pressing);
  };
  const release = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    pointer = undefined;
    tell(false);
  };
  e.classList.add('bl-pressing');
  e.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0 || e.getAttribute('aria-disabled') === 'true')
      return;
    if (pointer !== undefined) return;
    pointer = event.pointerId;
    tell(true);
  });
  // A held touch opens the browser's menu over a picture; the hold is the view's.
  e.addEventListener('contextmenu', (event) => {
    if (pointer !== undefined) event.preventDefault();
  });
  doc.addEventListener('pointerup', release, true);
  doc.addEventListener('pointercancel', release, true);
  onCleanup(() => {
    doc.removeEventListener('pointerup', release, true);
    doc.removeEventListener('pointercancel', release, true);
    if (pointer !== undefined) {
      pointer = undefined;
      tell(false);
    }
  });
  return e;
}

const unit = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

/** `.layerAlignment(x:y:)`: the view at that fraction of its ZStack, in a layer that fills the stack. */
export function m$layerAlignment(
  node: Node,
  at: Value<{ readonly x?: number; readonly y?: number } | null | undefined>,
): BloomElement {
  const view = element(node);
  const layer: BloomElement = el('div', 'bl-layer-at');
  layer.appendChild(view);
  bind(at, (point) => {
    const x = unit(point?.x, 0.5);
    const y = unit(point?.y, 0.5);
    layer.style.gridTemplateColumns = `${x}fr auto ${1 - x}fr`;
    layer.style.gridTemplateRows = `${y}fr auto ${1 - y}fr`;
  });
  return layer;
}
