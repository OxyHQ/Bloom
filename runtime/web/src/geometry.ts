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
