// `.onLayout { event in … }` on the DOM: the view's frame after each layout that changes it, as React Native's `onLayout`
// hands it over (`event.nativeEvent.layout`: `x` and `y` in its parent, `width` and `height` of its border box) and as
// SwiftUI's `onGeometryChange` reads it. The runtime measures (`ResizeObserver`); the app only reads what it is given, to
// time what it plays (a phrase that travels its own overflow), never to lay a view out from it.
//
// `.onVisible { visible in … }` is whether the view is on screen past a share of it, as an `IntersectionObserver` sees it.
import { element, type Node } from './core';
import type { BloomElement } from './nodes';
import { $v, effect, onCleanup, type Value } from './reactive';

/**
 * React Native's `LayoutChangeEvent`, as the DOM measures it. Its own `x`, `y`, `width` and `height` are the frame's too
 * (`.onLayout { size in w = size.width }`, as the standard library's docs write it), as on Android.
 */
export interface LayoutChangeEvent {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly nativeEvent: {
    readonly layout: {
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
    };
  };
}

export function m$onLayout(
  node: Node,
  handler: Value<((event: LayoutChangeEvent) => void) | undefined>,
): BloomElement {
  const e = element(node);
  if (typeof ResizeObserver === 'undefined') return e;
  effect(() => {
    const call = $v(handler);
    if (typeof call !== 'function') return;
    let last = '';
    // The frame is handed over in the next animation frame, never inside the observer's callback: an app that writes from it (a width
    // that sizes a mask, an offset) changes what this observer, or one around it, watches, and a change made inside the callback is the
    // browser's ResizeObserver loop. Measured again by then, the last frame of the moment is the one told.
    let told: LayoutChangeEvent | undefined;
    let frame = 0;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry?.borderBoxSize?.[0];
      const width = box ? box.inlineSize : e.offsetWidth;
      const height = box ? box.blockSize : e.offsetHeight;
      const layout = { x: e.offsetLeft, y: e.offsetTop, width, height };
      const key = `${layout.x},${layout.y},${width},${height}`;
      if (key === last) return;
      last = key;
      told = { ...layout, nativeEvent: { layout } };
      frame ||= requestAnimationFrame(() => {
        frame = 0;
        const event = told;
        told = undefined;
        if (event) call(event);
      });
    });
    observer.observe(e);
    onCleanup(() => {
      observer.disconnect();
      if (frame) cancelAnimationFrame(frame);
    });
  });
  return e;
}

/**
 * `.onToolbarRoom { width in … }`: the widest the toolbar action this view is in can grow before it takes room from the
 * top toolbar's title (its text, or its visual: Mention's mark in the middle) or its leading views (Bloom's `useTopToolbarActionWidth`:
 * the action's width, plus the room between the actions and what leads, less the row's gap), measured by the runtime after each layout that changes it; none outside
 * a top toolbar's actions. A launcher grows to a phrase as far as that room.
 */
export function m$onToolbarRoom(
  node: Node,
  handler: Value<((width: number | undefined) => void) | undefined>,
): BloomElement {
  const e = element(node);
  effect(() => {
    const call = $v(handler);
    if (typeof call !== 'function') return;
    let last: number | undefined | null = null;
    const report = (width: number | undefined) => {
      if (width === last) return;
      last = width;
      call(width);
    };
    // Laid out once the view is in the page: the toolbar it is in is found then.
    let observer: ResizeObserver | undefined;
    let slot: HTMLElement | undefined;
    const measure = () => {
      const trailing = e.closest<HTMLElement>('.bl-top-toolbar-trailing');
      const row = trailing?.parentElement;
      if (!trailing || !row) return report(undefined);
      let action: HTMLElement = e;
      while (action.parentElement && action.parentElement !== trailing)
        action = action.parentElement;
      // A contained slot is exactly the room left by the grid. Its caption
      // can animate within it without ever changing that measurement.
      const box = action.getBoundingClientRect();
      if (slot === action) return report(Math.floor(box.width + 0.01));
      const style = getComputedStyle(row);
      const rtl = style.direction === 'rtl';
      const bounds = row.getBoundingClientRect();
      const actions = trailing.getBoundingClientRect();
      // What leads: the leading views, the title's own text (its capsule) and its visual, whichever reaches furthest.
      const leads = [
        row.querySelector<HTMLElement>(':scope > .bl-top-toolbar-leading'),
        row.querySelector<HTMLElement>('.bl-top-toolbar-title-text'),
        row.querySelector<HTMLElement>('.bl-top-toolbar-visual'),
      ]
        .filter((n): n is HTMLElement => !!n && n.offsetWidth > 0)
        .map((n) => n.getBoundingClientRect());
      let boundary = rtl
        ? Math.min(bounds.right, ...leads.map((r) => r.left))
        : Math.max(bounds.left, ...leads.map((r) => r.right));
      // The title is a flex spacer even on a toolbar with no text. Its start includes
      // the leading gap. Count its insets, never the flexible part it gives back.
      const title = row.querySelector<HTMLElement>(':scope > .bl-top-toolbar-title');
      if (title) {
        const label = getComputedStyle(title);
        if (label.position !== 'absolute' && label.display !== 'none') {
          const start = title.getBoundingClientRect();
          const padding =
            (Number.parseFloat(label.paddingLeft) || 0) +
            (Number.parseFloat(label.paddingRight) || 0);
          boundary = rtl
            ? Math.min(boundary, start.right - padding)
            : Math.max(boundary, start.left + padding);
        }
      }
      // On the first layout every command is inline. A flex row can extend beyond its panel,
      // so using the group's intrinsic end as available space would prevent it from ever folding.
      const inset = Number.parseFloat(rtl ? style.paddingLeft : style.paddingRight) || 0;
      const end = rtl
        ? Math.max(actions.left, bounds.left + inset)
        : Math.min(actions.right, bounds.right - inset);
      const available = rtl ? boundary - end : end - boundary;
      const siblings = actions.width - box.width;
      const gap = Number.parseFloat(style.columnGap) || 0;
      report(Math.max(0, Math.floor(available - siblings - gap + 0.01)));
    };
    // It watches what the room is measured against (the row, what leads, the other actions), never the action this view is in nor the
    // group that holds it: the app grows the view to the room it is told, and an observer of the view would hear that growth as a
    // change of the room in the frame it was written (a ResizeObserver loop). Its own growth leaves the room as it was (as wide as
    // it grows, the actions' start moves back).
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      queueMicrotask(() => {
        if (!observer) return;
        const trailing = e.closest<HTMLElement>('.bl-top-toolbar-trailing');
        const row = trailing?.parentElement;
        if (row && trailing) {
          let action: HTMLElement = e;
          while (action.parentElement && action.parentElement !== trailing)
            action = action.parentElement;
          // A single button in a column can read a CSS-sized slot in a
          // centred bar. Observe only that slot, never the animated button.
          const button = e.closest('.bl-button:only-child');
          if (
            button?.parentElement === action &&
            action.classList.contains('bl-v') &&
            row.parentElement?.dataset.titleAlign === 'center' &&
            !row.querySelector(':scope > .bl-top-toolbar-search')
          ) {
            slot = action;
            slot.setAttribute('data-toolbar-flexible', '');
            observer.observe(slot);
            measure();
            return;
          }
          observer.observe(row);
          for (const child of Array.from(
            row.querySelectorAll<HTMLElement>(
              ':scope > *, .bl-top-toolbar-title-text, .bl-top-toolbar-visual',
            ),
          ))
            if (child !== trailing) observer?.observe(child);
          for (const other of Array.from(trailing.children))
            if (other !== action) observer?.observe(other);
        }
        measure();
      });
    }
    onCleanup(() => {
      observer?.disconnect();
      observer = undefined;
      slot?.removeAttribute('data-toolbar-flexible');
    });
  });
  return e;
}

/** One observer per threshold, shared by every view that asks for it, and what each of its views is told. */
const visibilityObservers = new Map<
  number,
  {
    readonly observer: IntersectionObserver;
    readonly tell: WeakMap<Element, (visible: boolean) => void>;
  }
>();

function visibilityObserver(threshold: number) {
  const known = visibilityObservers.get(threshold);
  if (known) return known;
  const tell = new WeakMap<Element, (visible: boolean) => void>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        // A view of no size is never on screen; one at exactly the threshold is.
        const visible = entry.isIntersecting && entry.intersectionRatio >= threshold - 1e-3;
        tell.get(entry.target)?.(visible);
      }
    },
    { threshold },
  );
  const shared = { observer, tell };
  visibilityObservers.set(threshold, shared);
  return shared;
}

/**
 * `.onVisible { visible in … }`, `.onVisible(0.6) { … }`: told `true` once at least that share of the view (half when none is given) is
 * on screen, inside the window and every scroller around it, and `false` once less of it is, or when the view goes while it was: what
 * an impression is counted from (Mention's feed: a post half on screen, for a second, as its web feed's observer and its native list's
 * `itemVisiblePercentThreshold: 50` count it). Told nothing until it changes. One `IntersectionObserver` per threshold for every view.
 */
export function m$onVisible(
  node: Node,
  thresholdOrAction:
    | Value<number | undefined | null>
    | Value<((visible: boolean) => unknown) | undefined | null>,
  action?: Value<((visible: boolean) => unknown) | undefined | null>,
): BloomElement {
  const e = element(node);
  const threshold = (action === undefined ? 0.5 : thresholdOrAction) as Value<
    number | undefined | null
  >;
  const handler = (action === undefined ? thresholdOrAction : action) as Value<
    ((visible: boolean) => unknown) | undefined | null
  >;
  if (typeof IntersectionObserver === 'undefined') return e;
  let visible = false;
  const tell = (now: boolean) => {
    if (now === visible) return;
    visible = now;
    const run = $v(handler);
    if (typeof run === 'function') void run(now);
  };
  effect(() => {
    const given = Number($v(threshold) ?? 0.5);
    const share = Number.isFinite(given) ? Math.min(1, Math.max(0, given)) : 0.5;
    const shared = visibilityObserver(share);
    shared.tell.set(e, tell);
    shared.observer.observe(e);
    onCleanup(() => {
      shared.observer.unobserve(e);
      shared.tell.delete(e);
    });
  });
  onCleanup(() => tell(false));
  return e;
}
