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

test('a picture opening the viewer leaves the page where it was: only the root is held still, focus never scrolls, nothing writes the offset', async () => {
  // Mention's page: a body as tall as the window (`height: 100%`) that the feed overflows. Hidden, that body clipped the page to the
  // window and the document's offset fell to 0: the feed jumped to its top under the viewer and stayed there once it closed.
  document.body.style.height = '100%';
  const [open, setOpen] = $signal(false);
  const app = host();
  const opener = document.createElement('button');
  app.appendChild(opener);
  opener.focus();
  const focus = jest.spyOn(HTMLElement.prototype, 'focus');
  const scrollTo = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});
  const intoView = jest.fn();
  const scrollIntoView = Element.prototype.scrollIntoView;
  Element.prototype.scrollIntoView = intoView;
  const dispose = mount(
    () => m$fullScreenCover(Button(Text('Open')), [open, setOpen] as const, Gallery(ITEMS)),
    app,
  );
  try {
    setOpen(true);
    await flush();
    expect(document.querySelector('.bl-gallery')).not.toBeNull();
    expect(document.documentElement.style.overflow).toBe('hidden');
    expect(document.body.style.overflow).toBe('');
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    await flush();
    expect(document.querySelector('.bl-gallery')).toBeNull();
    expect(document.documentElement.style.overflow).toBe('');
    expect(document.body.style.overflow).toBe('');
    // Focus went into the viewer and back to the picture, each time without scrolling to it.
    expect(focus.mock.calls.length).toBeGreaterThanOrEqual(2);
    for (const [options] of focus.mock.calls)
      expect(options).toMatchObject({ preventScroll: true });
    expect(document.activeElement).toBe(opener);
    expect(scrollTo).not.toHaveBeenCalled();
    expect(intoView).not.toHaveBeenCalled();
  } finally {
    dispose();
    app.remove();
    focus.mockRestore();
    scrollTo.mockRestore();
    Element.prototype.scrollIntoView = scrollIntoView;
    document.body.style.height = '';
  }
});

test('a body that scrolls itself is held still too, so the page under the viewer never moves', async () => {
  document.body.style.overflow = 'auto';
  const [open, setOpen] = $signal(true);
  const app = host();
  const dispose = mount(
    () => m$fullScreenCover(Button(Text('Open')), [open, setOpen] as const, Gallery(ITEMS)),
    app,
  );
  try {
    expect(document.body.style.overflow).toBe('hidden');
    setOpen(false);
    await flush();
    expect(document.body.style.overflow).toBe('auto');
  } finally {
    dispose();
    app.remove();
    document.body.style.overflow = '';
  }
});
