/** @jest-environment jsdom */
// What a page's first paint owes its pictures (`media-first-paint.ts`): the picture the server preloads (its LCP hint) loads at once and
// first, every other near the viewport; and when the reader saves data.

import { Image, mount } from '../index';
import { isPreloadedImage, resetMediaFirstPaint, savesData } from '../media-first-paint';

function drawn(build: () => unknown): { host: HTMLElement; dispose: () => void } {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const stop = mount(build as never, host);
  return {
    host,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

afterEach(() => {
  document.head.innerHTML = '';
  resetMediaFirstPaint();
  delete (navigator as { connection?: unknown }).connection;
});

test('an Image at the address the page preloads loads eagerly and first; any other lazily', () => {
  document.head.innerHTML =
    '<link rel="preload" as="image" href="https://cloud.oxy.so/a?variant=w320" fetchpriority="high">';
  const lcp = drawn(() => Image('https://cloud.oxy.so/a?variant=w320', 'A picture'));
  const img = lcp.host.querySelector('img') as HTMLImageElement;
  expect(img.loading).toBe('eager');
  expect(img.getAttribute('fetchpriority')).toBe('high');
  const other = drawn(() => Image('https://cloud.oxy.so/b?variant=w320', 'Another'));
  const lazy = other.host.querySelector('img') as HTMLImageElement;
  expect(lazy.loading).toBe('lazy');
  expect(lazy.hasAttribute('fetchpriority')).toBe(false);
  lcp.dispose();
  other.dispose();
});

test('a page with no image preload has every picture lazy', () => {
  expect(isPreloadedImage('https://cloud.oxy.so/a')).toBe(false);
  const page = drawn(() => Image('https://cloud.oxy.so/a', 'A'));
  expect((page.host.querySelector('img') as HTMLImageElement).loading).toBe('lazy');
  page.dispose();
});

test('a reader saves data with Save-Data or a 2G connection', () => {
  expect(savesData()).toBe(false);
  Object.defineProperty(navigator, 'connection', {
    configurable: true,
    get: () => ({ saveData: true }),
  });
  expect(savesData()).toBe(true);
  Object.defineProperty(navigator, 'connection', {
    configurable: true,
    get: () => ({ effectiveType: '2g' }),
  });
  expect(savesData()).toBe(true);
  Object.defineProperty(navigator, 'connection', {
    configurable: true,
    get: () => ({ effectiveType: '4g' }),
  });
  expect(savesData()).toBe(false);
});
