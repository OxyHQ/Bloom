// `.onLayout { event in … }` on the DOM: the view's frame after each layout that changes it, as React Native's `onLayout`
// hands it over (`event.nativeEvent.layout`: `x` and `y` in its parent, `width` and `height` of its border box) and as
// SwiftUI's `onGeometryChange` reads it. The runtime measures (`ResizeObserver`); the app only reads what it is given, to
// time what it plays (a phrase that travels its own overflow), never to lay a view out from it.
import type { Node } from './core';
import type { BloomElement } from './nodes';
import { $v, effect, onCleanup, type Value } from './reactive';

/** React Native's `LayoutChangeEvent`, as the DOM measures it. */
export interface LayoutChangeEvent {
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
  const e = node as BloomElement;
  if (typeof ResizeObserver === 'undefined') return e;
  effect(() => {
    const call = $v(handler);
    if (typeof call !== 'function') return;
    let last = '';
    const observer = new ResizeObserver(([entry]) => {
      const box = entry?.borderBoxSize?.[0];
      const width = box ? box.inlineSize : e.offsetWidth;
      const height = box ? box.blockSize : e.offsetHeight;
      const layout = { x: e.offsetLeft, y: e.offsetTop, width, height };
      const key = `${layout.x},${layout.y},${width},${height}`;
      if (key === last) return;
      last = key;
      call({ nativeEvent: { layout } });
    });
    observer.observe(e);
    onCleanup(() => observer.disconnect());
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
  const e = node as BloomElement;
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
    const measure = () => {
      const trailing = e.closest<HTMLElement>('.bl-top-toolbar-trailing');
      const row = trailing?.parentElement;
      if (!trailing || !row) return report(undefined);
      let action: HTMLElement = e;
      while (action.parentElement && action.parentElement !== trailing)
        action = action.parentElement;
      const rtl = getComputedStyle(row).direction === 'rtl';
      const actions = trailing.getBoundingClientRect();
      const box = action.getBoundingClientRect();
      // What leads: the leading views, the title's own text (its capsule) and its visual, whichever reaches furthest.
      const leads = [
        row.querySelector<HTMLElement>(':scope > .bl-top-toolbar-leading'),
        row.querySelector<HTMLElement>('.bl-top-toolbar-title-text'),
        row.querySelector<HTMLElement>('.bl-top-toolbar-visual'),
      ]
        .filter((n): n is HTMLElement => !!n && n.offsetWidth > 0)
        .map((n) => n.getBoundingClientRect());
      const boundary = rtl
        ? Math.min(row.getBoundingClientRect().right, ...leads.map((r) => r.left))
        : Math.max(row.getBoundingClientRect().left, ...leads.map((r) => r.right));
      const room = rtl ? boundary - actions.right : actions.left - boundary;
      const gap = Number.parseFloat(getComputedStyle(row).columnGap) || 0;
      report(Math.max(0, Math.floor(box.width + room - gap + 0.01)));
    };
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(measure);
      queueMicrotask(() => {
        const row = e.closest('.bl-top-toolbar-trailing')?.parentElement;
        observer?.observe(e);
        if (row)
          for (const child of Array.from(
            row.querySelectorAll(':scope > *, .bl-top-toolbar-title-text, .bl-top-toolbar-visual'),
          ))
            observer?.observe(child);
        measure();
      });
    }
    onCleanup(() => observer?.disconnect());
  });
  return e;
}
