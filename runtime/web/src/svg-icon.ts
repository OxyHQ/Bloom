// `SVGIcon("M…", "0 0 24 24")` on the DOM: a vector mark (a brand, a logo) as the path data of a view box, filled with the foreground (`.foreground(…)` tints it: the fill
// is `currentColor`), as large as its frame. Its box is the view box's own shape, so `.frame(height: …)` gives it its width; with no frame it is one `em` high.

import { bind, doc } from './core';
import type { BloomElement } from './nodes';
import type { Value } from './reactive';

const SVG_NS = 'http://www.w3.org/2000/svg';

export function SVGIcon(path: Value<string>, viewBox: Value<string> = '0 0 24 24'): BloomElement {
  const svg = doc().createElementNS(SVG_NS, 'svg') as unknown as BloomElement;
  svg.setAttribute('class', 'bl-svg-icon');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('focusable', 'false');
  const shape = doc().createElementNS(SVG_NS, 'path');
  shape.setAttribute('fill', 'currentColor');
  svg.appendChild(shape);
  bind(path, (d) => shape.setAttribute('d', String(d)));
  bind(viewBox, (box) => {
    const parts = String(box)
      .trim()
      .split(/[\s,]+/)
      .map(Number);
    const ok =
      parts.length === 4 &&
      parts.every(Number.isFinite) &&
      (parts[2] as number) > 0 &&
      (parts[3] as number) > 0;
    const text = ok ? parts.join(' ') : '0 0 24 24';
    svg.setAttribute('viewBox', text);
    const [, , w, h] = text.split(' ').map(Number) as [number, number, number, number];
    svg.style.aspectRatio = `${w} / ${h}`;
  });
  return svg;
}

/**
 * A 24-unit glyph as nodes, `size` pixels square, filled with the foreground and hidden from assistive technology: what a node draws for an
 * icon of its own (a tab's, a grip's). Built with the DOM, never as markup, so a page under Trusted Types (`require-trusted-types-for 'script'`)
 * draws it too.
 */
export function pathSvg(d: string, size: number): SVGSVGElement {
  const svg = doc().createElementNS(SVG_NS, 'svg');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'currentColor');
  svg.setAttribute('aria-hidden', 'true');
  const shape = doc().createElementNS(SVG_NS, 'path');
  shape.setAttribute('d', d);
  svg.appendChild(shape);
  return svg;
}
