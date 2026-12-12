/** @jest-environment jsdom */

import { pageStylesheet } from '../page-boot';

describe("a build's page handing its first paint to the app", () => {
  beforeEach(() => {
    document.head.innerHTML = '';
    document.body.innerHTML = '<div id="root"></div>';
  });

  it('turns the stylesheet asked for with the page on, and the entry draws once it has loaded', async () => {
    document.head.innerHTML =
      '<link rel="preload" as="style" href="/bloom.css" data-bloom-stylesheet>';
    const link = document.querySelector('link')!;
    let loaded = false;
    const waiting = pageStylesheet().then(() => {
      loaded = true;
    });
    // It is the stylesheet where it was in the head (before the prepaint's style, whose colours win), and the app waits for it.
    expect(link.rel).toBe('stylesheet');
    await Promise.resolve();
    expect(loaded).toBe(false);
    link.dispatchEvent(new Event('load'));
    await waiting;
    expect(loaded).toBe(true);
    // A page whose stylesheet holds the paint (`bloom dev web`) has nothing to wait for.
    document.head.innerHTML = '<link rel="stylesheet" href="/bloom.css">';
    await pageStylesheet();
  });
});
