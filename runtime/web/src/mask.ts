// `.mask(LinearGradient(…))` on the DOM: a mask that an `.animation()` in scope plays as the browser's transitions
// (`nodes.css`'s `.bl-animated` lists `mask-position`; the mask's size, its own frame, changes at once).
import { bind, type Node } from './core';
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

interface Cutout {
  readonly diameter: number;
  readonly x?: number | null;
  readonly y?: number | null;
  readonly over?: { readonly lowerBound: number; readonly upperBound: number } | null;
  readonly scale?: number | null;
  readonly dx?: number | null;
  readonly dy?: number | null;
}

/**
 * `.cutout(diameter: 90, x: 61, y: 170, over: 0...120, scale: 0.45, dy: 16)`: a circle `diameter` across cut out of the view,
 * its background included, so what is behind it shows through (a real gap round an avatar, never one painted in a fill): its
 * centre `x`, `y` px from the view's top leading corner (the right one in a right-to-left page), the view's centre where either is
 * left out; it may reach past the view's edges. Nothing is measured: the geometry is declared, and the rule is `nodes.css`'s
 * (`.bl-cutout`, a radial `mask-image` over custom properties). With `over`, the circle follows a view's
 * `.scrollLinked(over:scale:x:y:)` about its centre, through the same scroll-driven animation (`.bl-cutout-linked`), so the
 * browser runs it and nothing here reads a scroll position; where the browser has none it stays as at the range's start.
 */
export function m$cutout(node: Node, spec: Value<Cutout>): BloomElement {
  const e = element(node);
  e.classList.add('bl-cutout');
  bind(spec, (s) => {
    const set = (name: string, value: string | undefined) =>
      value === undefined
        ? e.style.removeProperty(`--bl-cut-${name}`)
        : e.style.setProperty(`--bl-cut-${name}`, value);
    // A field left out or `none` is the same: the default.
    const px = (n: number | null | undefined) => (n == null ? undefined : `${n}px`);
    const over = s.over ?? undefined;
    set('d', `${s.diameter}px`);
    set('x', px(s.x));
    set('y', px(s.y));
    e.classList.toggle('bl-cutout-linked', over !== undefined);
    set('from', over === undefined ? undefined : `${over.lowerBound}px`);
    set('to', over === undefined ? undefined : `${over.upperBound}px`);
    set('to-s', over === undefined || s.scale == null ? undefined : String(s.scale));
    set('to-dx', over === undefined ? undefined : px(s.dx));
    set('to-dy', over === undefined ? undefined : px(s.dy));
  });
  return e;
}
