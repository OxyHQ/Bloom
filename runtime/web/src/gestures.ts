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

// ---- drag and pinch ---------------------------------------------------------------------------------------------------------------
//
// `.drag { d in … }` (SwiftUI's `DragGesture().onChanged`): as a finger (or the mouse) moves the view, `d` is how far it has gone
// since it went down (`d.x`, `d.y`, px) and how fast it goes (`d.velocityX`, `d.velocityY`, px a second, over its last 100 ms).
// `.drag(.horizontal) { … }` moves along one axis only (the other reads 0) and leaves the other to the scroll under the view: the
// view's `touch-action` is `pan-y`, so a vertical swipe still scrolls the page. `.onDragEnded { d in … }` is told the same once the
// finger lets go, where the view decides where it rests (a flick's velocity). A drag starts past 8 px (3 with a mouse); the click
// that ends one is the drag's, never the view's `.onPress`.
//
// `.pinch { p in … }` (`MagnifyGesture`): two fingers' spread as a factor of where it began (`p.scale`, 2 twice as far apart) and
// how fast it changes (`p.velocity`, a second); `.onPinchEnded { p in … }` once fewer than two remain. A trackpad's pinch (a wheel
// with Ctrl, as browsers send it) is one too, ended 150 ms after its last step. The view takes the pinch from the browser's zoom.
//
// Both are one tracker per view (Pointer Events on the view, the moves and the release followed on the document), so a view that
// drags and pinches has one set of listeners.

/** `(x, y, velocityX, velocityY)`, the language's labelled tuple. */
export type DragValue = readonly [x: number, y: number, velocityX: number, velocityY: number];
/** `(scale, velocity)`, the language's labelled tuple. */
export type PinchValue = readonly [scale: number, velocity: number];
type Handler<T> = Value<((value: T) => unknown) | undefined | null>;

interface Gestures {
  axis: Value<string | undefined | null>;
  drag?: Handler<DragValue>;
  dragEnded?: Handler<DragValue>;
  pinch?: Handler<PinchValue>;
  pinchEnded?: Handler<PinchValue>;
}

const gestureTrackers = new WeakMap<Element, Gestures>();

/** The distance a press moves before it is a drag (a touch's slop; a mouse's is smaller). */
const DRAG_SLOP = { touch: 8, mouse: 3 } as const;
/** How far back a velocity is read. */
const VELOCITY_WINDOW = 100;
/** How long a trackpad's pinch rests before it has ended. */
const WHEEL_PINCH_END = 150;

interface Sample {
  readonly t: number;
  readonly x: number;
  readonly y: number;
}

/** Units a second from the samples of the last 100 ms (0 with fewer than two, or none apart in time). */
function velocity(samples: Sample[]): readonly [number, number] {
  const last = samples[samples.length - 1];
  if (!last) return [0, 0];
  let first = last;
  for (let i = samples.length - 1; i >= 0; i--) {
    const sample = samples[i];
    if (!sample || last.t - sample.t > VELOCITY_WINDOW) break;
    first = sample;
  }
  const dt = last.t - first.t;
  return dt > 0 ? [((last.x - first.x) / dt) * 1000, ((last.y - first.y) / dt) * 1000] : [0, 0];
}

function call<T>(handler: Handler<T> | undefined, value: T): void {
  const run = handler ? $v(handler) : undefined;
  if (run) void run(value);
}

/** The view's tracker, its listeners installed the first time a gesture modifier asks for it. */
function gestures(e: BloomElement): Gestures {
  const known = gestureTrackers.get(e);
  if (known) return known;
  const g: Gestures = { axis: undefined };
  gestureTrackers.set(e, g);
  const doc = e.ownerDocument;
  const pointers = new Map<number, { x: number; y: number }>();
  // The drag of the first pointer down.
  let drag:
    | { id: number; x0: number; y0: number; slop: number; moving: boolean; samples: Sample[] }
    | undefined;
  // The pinch of the first two pointers, or a trackpad's.
  let pinch: { d0: number; samples: Sample[]; wheel?: ReturnType<typeof setTimeout> } | undefined;
  let swallowClick = false;
  const axis = () => {
    const a = $v(g.axis);
    return a === 'horizontal' || a === 'vertical' ? a : undefined;
  };
  const dragValue = (x: number, y: number, still = false): DragValue => {
    const a = axis();
    const [vx, vy] = still ? [0, 0] : velocity(drag?.samples ?? []);
    const dx = x - (drag?.x0 ?? x);
    const dy = y - (drag?.y0 ?? y);
    return a === 'horizontal'
      ? [dx, 0, vx, 0]
      : a === 'vertical'
        ? [0, dy, 0, vy]
        : [dx, dy, vx, vy];
  };
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  const pinchValue = (scale: number): PinchValue => [scale, velocity(pinch?.samples ?? [])[0]];
  // `still`: a drag the browser cancelled or a second finger took over ends where it is, at no speed.
  const endDrag = (x: number, y: number, still: boolean) => {
    if (!drag) return;
    if (drag.moving) {
      call(g.dragEnded, dragValue(x, y, still));
      swallowClick = true;
      // A release with no click after it (a touch the browser does not click) leaves nothing to swallow.
      setTimeout(() => {
        swallowClick = false;
      }, 0);
    }
    drag = undefined;
  };
  const endPinch = () => {
    if (!pinch) return;
    const last = pinch.samples[pinch.samples.length - 1];
    call(g.pinchEnded, pinchValue(last ? last.x : 1));
    if (pinch.wheel) clearTimeout(pinch.wheel);
    pinch = undefined;
  };
  const move = (event: PointerEvent) => {
    const at = pointers.get(event.pointerId);
    if (!at) return;
    at.x = event.clientX;
    at.y = event.clientY;
    const t = performance.now();
    if (pinch && pointers.size >= 2) {
      const scale = pinch.d0 > 0 ? spread() / pinch.d0 : 1;
      pinch.samples.push({ t, x: scale, y: 0 });
      call(g.pinch, pinchValue(scale));
      return;
    }
    if (!drag || drag.id !== event.pointerId) return;
    drag.samples.push({ t, x: event.clientX, y: event.clientY });
    if (drag.samples.length > 32) drag.samples.splice(0, drag.samples.length - 32);
    const dx = event.clientX - drag.x0;
    const dy = event.clientY - drag.y0;
    if (!drag.moving) {
      const a = axis();
      const along =
        a === 'horizontal' ? Math.abs(dx) : a === 'vertical' ? Math.abs(dy) : Math.hypot(dx, dy);
      const across = a === 'horizontal' ? Math.abs(dy) : a === 'vertical' ? Math.abs(dx) : 0;
      if (along < drag.slop) {
        // The other axis went first: the scroll's, not this drag's.
        if (across >= drag.slop) drag = undefined;
        return;
      }
      drag.moving = true;
      try {
        e.setPointerCapture?.(event.pointerId);
      } catch {
        // A pointer the browser has let go of already.
      }
    }
    event.preventDefault();
    call(g.drag, dragValue(event.clientX, event.clientY));
  };
  const up = (event: PointerEvent) => {
    if (!pointers.has(event.pointerId)) return;
    const cancelled = event.type === 'pointercancel';
    if (drag?.id === event.pointerId) endDrag(event.clientX, event.clientY, cancelled);
    pointers.delete(event.pointerId);
    if (pinch && !pinch.wheel && pointers.size < 2) endPinch();
    if (pointers.size === 0) {
      doc.removeEventListener('pointermove', move, true);
      doc.removeEventListener('pointerup', up, true);
      doc.removeEventListener('pointercancel', up, true);
    }
  };
  e.addEventListener('pointerdown', (event) => {
    if (e.getAttribute('aria-disabled') === 'true') return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (pointers.size === 0) {
      doc.addEventListener('pointermove', move, true);
      doc.addEventListener('pointerup', up, true);
      doc.addEventListener('pointercancel', up, true);
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size === 1 && (g.drag || g.dragEnded)) {
      drag = {
        id: event.pointerId,
        x0: event.clientX,
        y0: event.clientY,
        slop: event.pointerType === 'mouse' ? DRAG_SLOP.mouse : DRAG_SLOP.touch,
        moving: false,
        samples: [{ t: performance.now(), x: event.clientX, y: event.clientY }],
      };
    } else if (pointers.size === 2 && (g.pinch || g.pinchEnded)) {
      // A second finger turns a drag into a pinch: the drag ends where it is.
      if (drag) {
        const at = pointers.get(drag.id);
        endDrag(at?.x ?? drag.x0, at?.y ?? drag.y0, true);
      }
      pinch = { d0: spread(), samples: [{ t: performance.now(), x: 1, y: 0 }] };
    }
  });
  // A trackpad's pinch: the browser sends it as a wheel with Ctrl held, its zoom kept for the view.
  e.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey || !(g.pinch || g.pinchEnded) || pointers.size > 0) return;
      event.preventDefault();
      const t = performance.now();
      if (!pinch) pinch = { d0: 0, samples: [{ t, x: 1, y: 0 }] };
      const previous = pinch.samples[pinch.samples.length - 1]?.x ?? 1;
      const scale = previous * Math.exp(-event.deltaY / 100);
      pinch.samples.push({ t, x: scale, y: 0 });
      call(g.pinch, pinchValue(scale));
      if (pinch.wheel) clearTimeout(pinch.wheel);
      pinch.wheel = setTimeout(() => {
        if (pinch) pinch.wheel = undefined;
        endPinch();
      }, WHEEL_PINCH_END);
    },
    { passive: false },
  );
  // The click a drag ends with is the drag's.
  e.addEventListener(
    'click',
    (event) => {
      if (!swallowClick) return;
      swallowClick = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    { capture: true },
  );
  // A picture or a link in the view would start the browser's own drag and drop.
  e.addEventListener('dragstart', (event) => {
    if (g.drag || g.dragEnded) event.preventDefault();
  });
  onCleanup(() => {
    doc.removeEventListener('pointermove', move, true);
    doc.removeEventListener('pointerup', up, true);
    doc.removeEventListener('pointercancel', up, true);
    if (pinch?.wheel) clearTimeout(pinch.wheel);
  });
  return g;
}

/** What the browser keeps of a touch on the view: the scroll along the axis the view does not move on, and no pinch it takes. */
function touchAction(e: BloomElement, g: Gestures): void {
  bind(g.axis, (a) => {
    const drags = !!(g.drag || g.dragEnded);
    const pinches = !!(g.pinch || g.pinchEnded);
    const pan =
      !drags && pinches
        ? 'pan-x pan-y'
        : drags && a === 'horizontal'
          ? 'pan-y'
          : drags && a === 'vertical'
            ? 'pan-x'
            : 'none';
    e.style.touchAction = pan;
    // A drag selects no text under the pointer.
    if (drags) e.style.userSelect = 'none';
  });
}

/** `.drag { d in … }`, `.drag(.horizontal) { d in … }`: told as a finger moves the view. */
export function m$drag(
  node: Node,
  axisOrAction: Value<string | undefined | null> | Handler<DragValue>,
  action?: Handler<DragValue>,
): BloomElement {
  const e = element(node);
  const g = gestures(e);
  if (action === undefined) g.drag = axisOrAction as Handler<DragValue>;
  else {
    g.axis = axisOrAction as Value<string | undefined | null>;
    g.drag = action;
  }
  touchAction(e, g);
  return e;
}

/** `.onDragEnded { d in … }`: told where a drag let go, and how fast it was going. */
export function m$onDragEnded(node: Node, action: Handler<DragValue>): BloomElement {
  const e = element(node);
  const g = gestures(e);
  g.dragEnded = action;
  touchAction(e, g);
  return e;
}

/** `.pinch { p in … }`: told as two fingers (or a trackpad) pinch the view. */
export function m$pinch(node: Node, action: Handler<PinchValue>): BloomElement {
  const e = element(node);
  const g = gestures(e);
  g.pinch = action;
  touchAction(e, g);
  return e;
}

/** `.onPinchEnded { p in … }`: told the pinch's last factor and speed once it ends. */
export function m$onPinchEnded(node: Node, action: Handler<PinchValue>): BloomElement {
  const e = element(node);
  const g = gestures(e);
  g.pinchEnded = action;
  touchAction(e, g);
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
