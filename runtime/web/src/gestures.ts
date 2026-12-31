// Generic pieces of the DOM runtime: a press told as it goes down and comes up (`.onPressingChanged`), a layer placed by a fraction
// of its stack (`.layerAlignment(x:y:)`), a drag, a pinch and a shake of the device (`.onShake`).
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

import { bind, el, element, type Node } from './core';
import type { BloomElement } from './nodes';
import { $v, onCleanup, type Value } from './reactive';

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
// since it went down (`d.x`, `d.y`, px), how fast it goes (`d.velocityX`, `d.velocityY`, px a second, over its last 100 ms) and
// where it went down (`d.startX`, `d.startY`, px from the view's top leading corner, as SwiftUI's `startLocation`: a stroke drawn
// with a finger is that point plus the distance).
// `.drag(.horizontal) { … }` moves along one axis only (the other reads 0) and leaves the other to the scroll under the view: the
// view's `touch-action` is `pan-y`, so a vertical swipe still scrolls the page. `.onDragEnded { d in … }` is told the same once the
// finger lets go, where the view decides where it rests (a flick's velocity). A drag starts past 8 px (3 with a mouse); the click
// that ends one is the drag's, never the view's `.onPress`.
//
// `.onPinchBegan` receives the first two fingers’ midpoint or the trackpad’s initial pointer, local to the view.
// `.pinch { p in … }` (`MagnifyGesture`): two fingers' spread as a factor of where it began (`p.scale`, 2 twice as far apart) and
// how fast it changes (`p.velocity`, a second), and the two fingers' turn since it began (`p.rotation`, degrees, clockwise: a sticker
// turned with two fingers); `.onPinchEnded { p in … }` once fewer than two remain. A trackpad's pinch (a wheel with Ctrl, as browsers
// send it) is one too, never turning, ended 150 ms after its last step. The view takes the pinch from the browser's zoom.
//
// Both are one tracker per view (Pointer Events on the view, the moves and the release followed on the document), so a view that
// drags and pinches has one set of listeners.

/** `(x, y, velocityX, velocityY, startX, startY)`, the language's labelled tuple. */
export type DragValue = readonly [
  x: number,
  y: number,
  velocityX: number,
  velocityY: number,
  startX: number,
  startY: number,
];
/** `(scale, velocity, rotation)`, the language's labelled tuple. */
export type PinchValue = readonly [scale: number, velocity: number, rotation: number];
type Handler<T> = Value<((value: T) => unknown) | undefined | null>;

interface Gestures {
  axis: Value<string | undefined | null>;
  /** A mouse drags the view too (`.mouseDrags`, true unless it says `false`); a finger and a pen always do. */
  mouse: Value<boolean | undefined | null>;
  fromTop?: Value<boolean | undefined | null>;
  drag?: Handler<DragValue>;
  dragEnded?: Handler<DragValue>;
  pinchBegan?: Handler<readonly [x: number, y: number]>;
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

/** The turn from angle `from` to `to` (degrees), the short way round: -180 to 180. */
export function turnBetween(from: number, to: number): number {
  const d = ((((to - from) % 360) + 540) % 360) - 180;
  return d === -180 ? 180 : d;
}

function call<T>(handler: Handler<T> | undefined, value: T): void {
  const run = handler ? $v(handler) : undefined;
  if (run) void run(value);
}

function takesPinch(g: Gestures): boolean {
  return !!(g.pinchBegan || g.pinch || g.pinchEnded);
}

/** The view's tracker, its listeners installed the first time a gesture modifier asks for it. */
function gestures(e: BloomElement): Gestures {
  const known = gestureTrackers.get(e);
  if (known) return known;
  const g: Gestures = { axis: undefined, mouse: undefined };
  gestureTrackers.set(e, g);
  const doc = e.ownerDocument;
  const pointers = new Map<number, { x: number; y: number }>();
  // The drag of the first pointer down.
  let drag:
    | {
        id: number;
        x0: number;
        y0: number;
        // Where it went down, from the view's top leading corner.
        sx: number;
        sy: number;
        slop: number;
        moving: boolean;
        fromTop: boolean;
        samples: Sample[];
      }
    | undefined;
  // The pinch of the first two pointers, or a trackpad's: their spread as it began, their angle at the last move, and the turn so far.
  let pinch:
    | {
        d0: number;
        a0: number;
        turn: number;
        samples: Sample[];
        wheel?: ReturnType<typeof setTimeout>;
      }
    | undefined;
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
    const sx = drag?.sx ?? 0;
    const sy = drag?.sy ?? 0;
    return a === 'horizontal'
      ? [dx, 0, vx, 0, sx, sy]
      : a === 'vertical'
        ? [0, dy, 0, vy, sx, sy]
        : [dx, dy, vx, vy, sx, sy];
  };
  const spread = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0;
  };
  // The line from the first finger to the second, in degrees (clockwise: the screen's y grows down).
  const angle = () => {
    const [a, b] = [...pointers.values()];
    return a && b ? (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI : 0;
  };
  const pinchValue = (scale: number): PinchValue => [
    scale,
    velocity(pinch?.samples ?? [])[0],
    pinch?.turn ?? 0,
  ];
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
  // Convert client coordinates once at the start of each gesture. The view may
  // have moved since the first pointer went down.
  const localPoint = (x: number, y: number) => {
    const box = e.getBoundingClientRect();
    return { x: x - box.left, y: y - box.top };
  };
  const beginPinch = (x: number, y: number) => {
    if (!g.pinchBegan) return;
    const point = localPoint(x, y);
    call(g.pinchBegan, [point.x, point.y]);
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
      // Step by step, so a turn past half a circle keeps counting rather than wrapping.
      const now = angle();
      pinch.turn += turnBetween(pinch.a0, now);
      pinch.a0 = now;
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
      // Choose once at touch slop. Reversing a scroll halfway through never
      // hands it to the drawer, even if the scroll just reached its top.
      if (drag.fromTop && dy <= 0) {
        drag = undefined;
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
    // `.mouseDrags(false)`: a mouse's press stays a click (and its text a selection); only a finger or a pen drags the view.
    const mouseDrags = event.pointerType !== 'mouse' || $v(g.mouse) !== false;
    const fromTop = !!$v(g.fromTop);
    const away = fromTop && (e.closest('.bl-scroll')?.scrollTop ?? 0) > 0;
    if (pointers.size === 1 && (g.drag || g.dragEnded) && mouseDrags && !away) {
      const point = localPoint(event.clientX, event.clientY);
      drag = {
        id: event.pointerId,
        x0: event.clientX,
        y0: event.clientY,
        sx: point.x,
        sy: point.y,
        slop: event.pointerType === 'mouse' ? DRAG_SLOP.mouse : DRAG_SLOP.touch,
        moving: false,
        fromTop,
        samples: [{ t: performance.now(), x: event.clientX, y: event.clientY }],
      };
    } else if (pointers.size === 2 && takesPinch(g)) {
      // A pending wheel timeout must not end the new two-finger pinch.
      if (pinch?.wheel) endPinch();
      // A second finger turns a drag into a pinch: the drag ends where it is.
      if (drag) {
        const at = pointers.get(drag.id);
        endDrag(at?.x ?? drag.x0, at?.y ?? drag.y0, true);
      }
      pinch = {
        d0: spread(),
        a0: angle(),
        turn: 0,
        samples: [{ t: performance.now(), x: 1, y: 0 }],
      };
      if (g.pinchBegan) {
        const first = pointers.values().next().value;
        if (first) beginPinch((first.x + event.clientX) / 2, (first.y + event.clientY) / 2);
      }
    }
  });
  // A trackpad's pinch: the browser sends it as a wheel with Ctrl held, its zoom kept for the view.
  e.addEventListener(
    'wheel',
    (event) => {
      if (!event.ctrlKey || !takesPinch(g) || pointers.size > 0) return;
      if (e.getAttribute('aria-disabled') === 'true') return;
      event.preventDefault();
      const t = performance.now();
      if (!pinch) {
        pinch = { d0: 0, a0: 0, turn: 0, samples: [{ t, x: 1, y: 0 }] };
        beginPinch(event.clientX, event.clientY);
      }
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
    if (g.fromTop !== undefined) return;
    const drags = !!(g.drag || g.dragEnded);
    const pinches = takesPinch(g);
    const pan =
      !drags && pinches
        ? 'pan-x pan-y'
        : drags && a === 'horizontal'
          ? 'pan-y'
          : drags && a === 'vertical'
            ? 'pan-x'
            : 'none';
    e.style.touchAction = pan;
  });
  // A drag selects no text under the pointer; one a mouse never starts leaves a mouse its selection.
  bind(g.mouse, (mouse) => {
    const drags = !!(g.drag || g.dragEnded);
    e.style.userSelect = drags && mouse !== false ? 'none' : '';
  });
}

/**
 * The vertical drag of a scroll's content. Until the tray is fully open it
 * takes the drag. Once open only pulling down from the very top resizes it.
 * Decide the browser's pan directions before pointerdown. Normal scrolling,
 * momentum and tap dispatch stay with the browser.
 */
export function m$dragFromScrollTop(
  node: Node,
  value: Value<boolean | undefined | null> = true,
): BloomElement {
  const e = element(node);
  const g = gestures(e);
  g.fromTop = value;
  let disposed = false;
  let origin: HTMLElement | undefined;
  let observer: IntersectionObserver | undefined;
  let away = false;
  const update = () => {
    e.style.touchAction = !$v(value)
      ? 'pan-x'
      : away
        ? 'auto'
        : 'var(--bl-vertical-pan, pan-x pan-down)';
  };
  e.classList.add('bl-drag-scroll-top');
  bind(value, update);
  queueMicrotask(() => {
    if (disposed) return;
    const scroller = e.closest('.bl-scroll');
    if (!scroller || typeof IntersectionObserver === 'undefined') return;
    if (
      e.parentElement === scroller &&
      globalThis.CSS?.supports?.('container-type', 'scroll-state')
    )
      return;
    // The root marker belongs to the scroll view, outside the app's rows.
    // The browser notifies us at the boundary rather than on every movement.
    origin = e.ownerDocument.createElement('span');
    origin.className = 'bl-drag-origin';
    origin.setAttribute('aria-hidden', 'true');
    scroller.append(origin);
    observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry || disposed) return;
        away = entry.intersectionRatio < 1;
        update();
      },
      { root: scroller, threshold: 1 },
    );
    observer.observe(origin);
  });
  onCleanup(() => {
    disposed = true;
    observer?.disconnect();
    origin?.remove();
  });
  return e;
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

/**
 * `.mouseDrags(false)`: a mouse never drags the view, a finger and a pen still do. A row that swipes under a finger keeps, for a mouse,
 * its clicks, its text and its hover (BloomUI's `MailRow`, whose actions a pointer reaches by its menu). `.mouseDrags()` is `true`.
 */
export function m$mouseDrags(
  node: Node,
  value: Value<boolean | undefined | null> = true,
): BloomElement {
  const e = element(node);
  const g = gestures(e);
  g.mouse = value;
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

/** `.onPinchBegan { p in … }`: the initial local midpoint, once before the first pinch update. */
export function m$onPinchBegan(
  node: Node,
  action: Handler<readonly [x: number, y: number]>,
): BloomElement {
  const e = element(node);
  const g = gestures(e);
  g.pinchBegan = action;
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

// ---- shake --------------------------------------------------------------------------------------------------------------------------
//
// `.onShake { … }`: the device shaken while the view is on screen (a Frames photo that develops). The browser's `devicemotion`, where
// it gives one (a phone's Chrome; a desktop never fires), heard only while the view is drawn: past 2.5 g of acceleration, gravity
// included, once a second at most. Safari on iOS asks a permission first, which a press must request: there it never fires.

/** The acceleration past which a move of the device is a shake: 2.5 g. */
export const SHAKE_THRESHOLD = 2.5 * 9.80665;
/** A shake is told once a second at most. */
const SHAKE_DEBOUNCE = 1000;

/** Whether one `devicemotion` reading is a shake: its acceleration (gravity included) past {@link SHAKE_THRESHOLD}. */
export function shaken(
  a: { x?: number | null; y?: number | null; z?: number | null } | null | undefined,
): boolean {
  if (!a) return false;
  const x = a.x ?? 0;
  const y = a.y ?? 0;
  const z = a.z ?? 0;
  return Math.hypot(x, y, z) > SHAKE_THRESHOLD;
}

/** `.onShake { … }`: told when the device is shaken while the view is drawn. */
export function m$onShake(
  node: Node,
  action: Value<(() => unknown) | undefined | null>,
): BloomElement {
  const e = element(node);
  const win = e.ownerDocument.defaultView;
  if (!win || !('DeviceMotionEvent' in win)) return e;
  let last = Number.NEGATIVE_INFINITY;
  const listener = (event: DeviceMotionEvent) => {
    if (!shaken(event.accelerationIncludingGravity)) return;
    const t = performance.now();
    if (t - last < SHAKE_DEBOUNCE) return;
    last = t;
    const run = $v(action);
    if (run) void run();
  };
  win.addEventListener('devicemotion', listener);
  onCleanup(() => win.removeEventListener('devicemotion', listener));
  return e;
}

const unit = (v: unknown, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;

/** `.layerAlignment(x:y:)`: the view at that fraction of its ZStack, in a layer that fills the stack. */
export function m$layerAlignment(
  node: Node,
  at: Value<
    { readonly x?: number; readonly y?: number; readonly centered?: boolean } | null | undefined
  >,
): BloomElement {
  const view = element(node);
  const layer: BloomElement = el('div', 'bl-layer-at');
  layer.appendChild(view);
  let x = 0.5;
  // A view as wide as a share of what it is in (`.frame(width: "45%")`, `--bl-share-w`, `m$frame`) takes that share of the stack, as Compose
  // and SwiftUI measure it: its column is the share (a percentage of the layer, which is the stack's width), not the `auto` column a percentage
  // would be taken of (a share of the room the view itself makes). The room on either side is still split by the fraction.
  const columns = () => {
    const share = Number.parseFloat(view.style.getPropertyValue('--bl-share-w'));
    layer.style.gridTemplateColumns = Number.isFinite(share)
      ? `${x}fr ${share}% ${1 - x}fr`
      : `${x}fr auto ${1 - x}fr`;
  };
  view.$shareChanged = columns;
  bind(at, (point) => {
    // A projected point belongs to the whole canvas. Move that layer, leaving
    // the view's own transform available for zoom, rotation and selection.
    const centered = point?.centered;
    layer.style.translate = centered
      ? `${((point.x ?? 0.5) - 0.5) * 100}% ${((point.y ?? 0.5) - 0.5) * 100}%`
      : '';
    x = centered ? 0.5 : unit(point?.x, 0.5);
    const y = centered ? 0.5 : unit(point?.y, 0.5);
    columns();
    layer.style.gridTemplateRows = `${y}fr auto ${1 - y}fr`;
  });
  return layer;
}
