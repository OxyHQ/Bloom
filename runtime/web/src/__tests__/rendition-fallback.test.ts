/** @jest-environment jsdom */
// A size of an Oxy picture that does not load is asked again as the picture itself (`rendition-fallback.ts`).

import { Image, mount } from '../index';
import { originalOfRendition } from '../rendition-fallback';

test('the original of a rendition drops variant and revision; anything else is not one', () => {
  expect(originalOfRendition('https://cloud.oxy.so/6a5b746c27edd301c7792986?variant=w1280')).toBe(
    'https://cloud.oxy.so/6a5b746c27edd301c7792986',
  );
  expect(
    originalOfRendition(
      'https://cloud.oxy.so/abc?variant=w320&revision=2026-10-23T10%3A14%3A15.123Z',
    ),
  ).toBe('https://cloud.oxy.so/abc');
  expect(originalOfRendition('https://cloud.oxy.so/abc')).toBeNull();
  expect(originalOfRendition('https://example.com/abc?variant=w320')).toBeNull();
  expect(originalOfRendition('data:image/png;base64,AAAA')).toBeNull();
});

test('an Image whose size fails loads the original, and its own error listener hears nothing', () => {
  const host = document.createElement('div');
  document.body.appendChild(host);
  const heard: string[] = [];
  const stop = mount(
    (() => Image('https://cloud.oxy.so/abc?variant=w640', 'A picture')) as never,
    host,
  );
  const img = host.querySelector('img') as HTMLImageElement;
  img.addEventListener('error', () => heard.push(img.src));

  img.dispatchEvent(new Event('error'));
  expect(img.src).toBe('https://cloud.oxy.so/abc');
  expect(heard).toEqual([]);

  // The original's own failure is the picture's.
  img.dispatchEvent(new Event('error'));
  expect(img.src).toBe('https://cloud.oxy.so/abc');
  expect(heard).toEqual(['https://cloud.oxy.so/abc']);
  stop();
  host.remove();
});
