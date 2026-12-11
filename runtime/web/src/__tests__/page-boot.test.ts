/** @jest-environment jsdom */

import { mount, Skeleton, Text } from '../index';
import { pageStylesheet, releaseFirstFrame } from '../page-boot';

const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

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

  it("keeps the server's first frame until the app shows the same screen, then both change in one frame", async () => {
    document.body.insertAdjacentHTML(
      'beforeend',
      '<div data-bloom-first-frame="public"><p>The post, from the server</p></div>',
    );
    const root = document.getElementById('root')!;
    // The screen in the window still shows a placeholder: the frame stays.
    let placeholder = true;
    const box = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      return this.classList.contains('bl-skeleton') && placeholder
        ? ({ width: 100, height: 20, top: 10, bottom: 30, left: 0, right: 100 } as DOMRect)
        : box.call(this);
    };
    try {
      mount(() => [Text('The post'), Skeleton('rect')], root);
      await frame();
      await frame();
      expect(document.querySelector('[data-bloom-first-frame]')).not.toBeNull();
      // The content came: the frame goes at the next animation frame.
      placeholder = false;
      await frame();
      await frame();
      expect(document.querySelector('[data-bloom-first-frame]')).toBeNull();
    } finally {
      HTMLElement.prototype.getBoundingClientRect = box;
    }
  });

  it('never touches a frame for a view mounted anywhere but the page root', async () => {
    document.body.insertAdjacentHTML('beforeend', '<div data-bloom-first-frame="public"></div>');
    const other = document.body.appendChild(document.createElement('div'));
    releaseFirstFrame(other);
    await frame();
    expect(document.querySelector('[data-bloom-first-frame]')).not.toBeNull();
  });
});
