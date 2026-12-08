// `.mask(LinearGradient(…))` on the DOM: a mask that an `.animation()` in scope plays as the browser's transitions
// (`nodes.css`'s `.bl-animated` lists `mask-position`; the mask's size, its own frame, changes at once).
import type { Node } from './core';
import type { BloomElement } from './nodes';
import { $v, effect, onCleanup, type Value } from './reactive';

function element(node: Node): BloomElement {
  return node as BloomElement;
}

/**
 * `.mask(LinearGradient(stops: …, startPoint: .leading, endPoint: .trailing))`: the view is drawn only where the gradient is
 * opaque (SwiftUI's `.mask`, CSS's `mask-image`): an edge that fades, a reveal that sweeps. The gradient view's own frame
 * and offset place the mask over the view (`.frame(width: w * 3).offset(x: -2 * w * p)`: `mask-size` and
 * `mask-position`), so an `.animation()` in scope plays a mask that moves. The mask is a gradient: any other view is drawn
 * as the view's mask when it paints a CSS image.
 */
export function m$mask(node: Node, mask: Value<Node>): BloomElement {
  const e = element(node);
  effect(() => {
    const source = $v(mask) as HTMLElement | undefined;
    if (!source || !(source instanceof HTMLElement)) return;
    const copy = () => {
      const image = source.style.backgroundImage;
      const width = source.style.width;
      const height = source.style.height;
      // `.offset(x:y:)` draws `translate(x, y)` (`m$offset`).
      const shift = /translate\(([^,]+),\s*([^)]+)\)/.exec(source.style.transform);
      e.style.setProperty('mask-image', image || 'none');
      e.style.setProperty('-webkit-mask-image', image || 'none');
      e.style.setProperty('mask-repeat', 'no-repeat');
      e.style.setProperty('-webkit-mask-repeat', 'no-repeat');
      const size = `${width && width !== 'auto' ? width : '100%'} ${height && height !== 'auto' ? height : '100%'}`;
      e.style.setProperty('mask-size', size);
      e.style.setProperty('-webkit-mask-size', size);
      const x = shift?.[1]?.trim() ?? '0px';
      const y = shift?.[2]?.trim() ?? '0px';
      e.style.setProperty('mask-position', `${x} ${y}`);
      e.style.setProperty('-webkit-mask-position', `${x} ${y}`);
    };
    copy();
    // The gradient's colours, frame and offset are its own bindings: follow them as they change.
    const watch = typeof MutationObserver === 'undefined' ? undefined : new MutationObserver(copy);
    watch?.observe(source, { attributes: true, attributeFilter: ['style'] });
    onCleanup(() => {
      watch?.disconnect();
      for (const p of ['mask-image', 'mask-repeat', 'mask-size', 'mask-position']) {
        e.style.removeProperty(p);
        e.style.removeProperty(`-webkit-${p}`);
      }
    });
  });
  return e;
}
