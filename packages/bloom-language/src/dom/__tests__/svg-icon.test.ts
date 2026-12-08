/** @jest-environment jsdom */
// `SVGIcon`: a vector mark as a path in a view box, filled with the foreground, shaped like its box.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { $signal, m$foreground, mount, SVGIcon } from '../index';

test('draws the path in its view box, filled with the foreground, shaped as the box is', () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount((() => SVGIcon('M0 0H10V4Z', '0 0 10 4')) as never, host);
  const svg = host.querySelector('svg.bl-svg-icon') as SVGElement;
  expect(svg.getAttribute('viewBox')).toBe('0 0 10 4');
  expect(svg.style.aspectRatio).toBe('10 / 4');
  const path = svg.querySelector('path') as SVGPathElement;
  expect(path.getAttribute('d')).toBe('M0 0H10V4Z');
  expect(path.getAttribute('fill')).toBe('currentColor');
  expect(svg.getAttribute('aria-hidden')).toBe('true');
  stop();
  host.remove();
});

test('a view box that is no box is 24 by 24, a path that follows a signal is redrawn', async () => {
  const [d, setD] = $signal('M1 1H2Z');
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(
    (() => m$foreground(SVGIcon(d, 'nonsense'), 'primary') as never) as never,
    host,
  );
  const svg = host.querySelector('svg') as SVGElement;
  expect(svg.getAttribute('viewBox')).toBe('0 0 24 24');
  setD('M3 3H4Z');
  await Promise.resolve();
  expect(svg.querySelector('path')?.getAttribute('d')).toBe('M3 3H4Z');
  stop();
  host.remove();
});
