/** @jest-environment jsdom */
// `.fullScreenCover($open, Gallery(items))`: the kit's `ZoomableMediaGallery` on the DOM. It opens on its page with the counter, the
// active picture's alt text and the arrows; a press on the page closes it and clears the binding once it has gone; Escape closes
// it; `.page` follows a turn; and its pictures take the gallery's corner.

import { mount } from '../core';
import { Gallery, m$fullScreenCover } from '../gallery';
import { Button, Text } from '../nodes';
import { m$mediaCorner, m$page } from '../modifiers';
import { $signal } from '../reactive';

const ITEMS = [
  { uri: 'https://example.test/a.jpg', alt: 'A dog on a beach', aspectRatio: 1.5 },
  { uri: 'https://example.test/b.jpg' },
  { uri: 'https://example.test/c.jpg', alt: '  ' },
];

beforeAll(() => {
  // Under reduced motion every flight is immediate: the test reads where it lands.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: query.includes('reduce'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
});

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function host(): HTMLElement {
  const app = document.createElement('div');
  document.body.appendChild(app);
  return app;
}

test('a gallery opens on its page with its counter, alt text and arrows, and closes on a press', async () => {
  const [open, setOpen] = $signal(false);
  const [page, setPage] = $signal(1);
  const app = host();
  const dispose = mount(
    () =>
      m$fullScreenCover(
        Button(Text('Open')),
        [open, setOpen] as const,
        m$mediaCorner(m$page(Gallery(ITEMS), [page, setPage] as const), '15'),
      ),
    app,
  );
  try {
    expect(document.querySelector('.bl-gallery')).toBeNull();
    setOpen(true);
    await flush();
    const root = document.querySelector<HTMLElement>('.bl-gallery')!;
    expect(root.getAttribute('role')).toBe('dialog');
    expect(root.classList.contains('bl-gallery-settled')).toBe(true);
    expect(root.style.getPropertyValue('--bl-gallery-corner')).toBe('15px');
    expect(root.querySelectorAll('.bl-gallery-page')).toHaveLength(3);
    expect(root.querySelector('.bl-gallery-counter')!.textContent).toBe('2 / 3');
    expect(root.querySelectorAll('.bl-gallery-dot.bl-gallery-mark-on')).toHaveLength(1);
    // The second picture has no alt text.
    expect((root.querySelector('.bl-gallery-caption') as HTMLElement).hidden).toBe(true);
    const [previous, next] = root.querySelectorAll<HTMLButtonElement>('.bl-gallery-arrow');
    expect(previous!.style.visibility).toBe('');
    expect(next!.style.visibility).toBe('');
    expect(previous!.getAttribute('aria-label')).toBe('Previous item');
    // A press on the page closes the viewer, and then the binding.
    root.querySelector<HTMLElement>('.bl-gallery-page')!.click();
    expect(document.querySelector('.bl-gallery')).toBeNull();
    await flush();
    expect(open()).toBe(false);
  } finally {
    dispose();
    app.remove();
  }
});

test('Escape closes a gallery, and the binding turning false closes it too', async () => {
  const [open, setOpen] = $signal(true);
  const app = host();
  const dispose = mount(
    () =>
      m$fullScreenCover(Button(Text('Open')), [open, setOpen] as const, Gallery(ITEMS.slice(0, 1))),
    app,
  );
  try {
    const root = document.querySelector<HTMLElement>('.bl-gallery')!;
    // One picture: no indicator, no arrows; its alt text is the caption.
    expect((root.querySelector('.bl-gallery-indicator') as HTMLElement).hidden).toBe(true);
    expect((root.querySelector('.bl-gallery-arrows') as HTMLElement).hidden).toBe(true);
    expect(root.querySelector('.bl-gallery-caption-text')!.textContent).toBe('A dog on a beach');
    expect(root.querySelector('img')!.alt).toBe('A dog on a beach');
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    expect(document.querySelector('.bl-gallery')).toBeNull();
    await flush();
    expect(open()).toBe(false);
    setOpen(true);
    await flush();
    expect(document.querySelector('.bl-gallery')).not.toBeNull();
    setOpen(false);
    await flush();
    expect(document.querySelector('.bl-gallery')).toBeNull();
  } finally {
    dispose();
    app.remove();
  }
});
