/** @jest-environment jsdom */
// `Icon(.name)`: a glyph of Bloom's set, filled with the foreground by the nonzero rule (as Android and SwiftUI fill it, and as
// Material's slashed glyphs need), decorative unless `.label("…")` names it.

import { GlyphMetaHeartpano, GlyphMicOff } from '../glyphs';
import { $signal, Icon, m$label, mount } from '../index';

function draw(view: () => unknown): { host: HTMLElement; stop: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(view as never, host);
  return {
    host,
    stop: () => {
      stop();
      host.remove();
    },
  };
}

test('a glyph is its path on the 24-unit grid, in the foreground, filled by the nonzero rule', () => {
  const { host, stop } = draw(() => Icon(GlyphMicOff));
  const svg = host.querySelector('.bl-icon svg') as SVGElement;
  expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
  const path = svg.querySelector('path') as SVGPathElement;
  expect(path.getAttribute('d')).toBe(GlyphMicOff);
  expect(path.getAttribute('fill')).toBe('currentColor');
  // Even-odd would cut the slash out of the microphone where they overlap.
  expect(path.hasAttribute('fill-rule')).toBe(false);
  stop();
});

test('a glyph is decorative until a label names it, then it is an image of that name', async () => {
  const [name, setName] = $signal<string | null>('Liked');
  const { host, stop } = draw(() => m$label(Icon(GlyphMetaHeartpano), name));
  const icon = host.querySelector('.bl-icon') as HTMLElement;
  expect(icon.getAttribute('role')).toBe('img');
  expect(icon.getAttribute('aria-label')).toBe('Liked');
  expect(icon.hasAttribute('aria-hidden')).toBe(false);
  setName(null);
  await Promise.resolve();
  expect(icon.getAttribute('aria-hidden')).toBe('true');
  expect(icon.hasAttribute('role')).toBe(false);
  expect(icon.hasAttribute('aria-label')).toBe(false);
  stop();
});

test('an unlabelled glyph is hidden from assistive technology', () => {
  const { host, stop } = draw(() => Icon(GlyphMetaHeartpano));
  expect(host.querySelector('.bl-icon')?.getAttribute('aria-hidden')).toBe('true');
  stop();
});
