/** @jest-environment jsdom */
// `.fullScreenCover($open, Gallery(items))`: the kit's `ZoomableMediaGallery` on the DOM. It opens on its page with the counter, the
// active picture's alt text and the arrows; a press on the page closes it and clears the binding once it has gone; Escape closes
// it; `.page` follows a turn; and its pictures take the gallery's corner. It opens out of the thumbnail pressed and closes into
// where that thumbnail is then (the kit's measured flight), and under reduced motion only fades.

import { mount } from '../core';
import { Image } from '../display';
import { Gallery, galleryFrame, m$fullScreenCover } from '../gallery';
import { Button, Text } from '../nodes';
import { m$mediaCorner, m$page } from '../modifiers';
import { $signal } from '../reactive';

const ITEMS = [
  { uri: 'https://example.test/a.jpg', alt: 'A dog on a beach', aspectRatio: 1.5 },
  { uri: 'https://example.test/b.jpg' },
  { uri: 'https://example.test/c.jpg', alt: '  ' },
];

let reduce = true;
beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: reduce && query.includes('reduce'),
      media: query,
      addEventListener() {},
      removeEventListener() {},
    }),
  });
});
beforeEach(() => {
  reduce = true;
  // The frames are the fake clock's; promises and `flush` stay real.
  jest.useFakeTimers({
    doNotFake: ['queueMicrotask', 'nextTick', 'setTimeout', 'clearTimeout', 'setImmediate'],
  });
});
afterEach(() => jest.useRealTimers());

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
/** Past the longest flight (the open's 300 ms). */
const land = () => jest.advanceTimersByTime(400);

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
    land();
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
    land();
    expect(document.querySelector('.bl-gallery')).toBeNull();
    await flush();
    expect(open()).toBe(false);
  } finally {
    dispose();
    app.remove();
  }
});

test('a gallery has a Close control at the start of its top row, and its backdrop is opaque: nothing of the page shows through', async () => {
  const [open, setOpen] = $signal(false);
  const app = host();
  const dispose = mount(
    () => m$fullScreenCover(Button(Text('Open')), [open, setOpen] as const, Gallery(ITEMS)),
    app,
  );
  try {
    setOpen(true);
    await flush();
    land();
    const root = document.querySelector<HTMLElement>('.bl-gallery')!;
    const top = root.querySelector<HTMLElement>(':scope > .bl-gallery-top')!;
    const close = top.firstElementChild as HTMLButtonElement;
    expect(close.classList.contains('bl-gallery-close-button')).toBe(true);
    expect(close.getAttribute('aria-label')).toBe('Close media viewer');
    expect(close.hidden).toBe(false);
    // Share stays in the row's end; jsdom has no share sheet, so it is hidden there.
    expect(top.lastElementChild?.classList.contains('bl-gallery-share-button')).toBe(true);
    close.click();
    land();
    expect(document.querySelector('.bl-gallery')).toBeNull();
    await flush();
    expect(open()).toBe(false);
  } finally {
    dispose();
    app.remove();
  }
  const css = require('node:fs').readFileSync(
    require('node:path').join(__dirname, '../nodes.css'),
    'utf8',
  ) as string;
  const rule = (selector: string) => css.split(`${selector} {`)[1]!.split('}')[0]!;
  // The canvas over the whole window (the `page` style: the theme's background), never the overlays' see-through scrim.
  expect(rule('.bl-gallery > .bl-gallery-backdrop')).toContain(
    'background-color: var(--media-canvas);',
  );
  expect(rule('.bl-gallery > .bl-gallery-backdrop')).toContain('backdrop-filter: none;');
  expect(rule('.bl-gallery-opaque .bl-gallery-backdrop')).toContain(
    'background-color: var(--background);',
  );
});

test("a page whose picture does not load shows Bloom's failed-media state, not the feed's copy or a blank box", async () => {
  const [open, setOpen] = $signal(true);
  const app = host();
  const items = [
    { uri: 'https://example.test/missing.jpg', previewUri: 'https://example.test/thumb.jpg' },
  ];
  const dispose = mount(
    () => m$fullScreenCover(Button(Text('Open')), [open, setOpen] as const, Gallery(items)),
    app,
  );
  try {
    land();
    const box = document.querySelector<HTMLElement>('.bl-gallery-media')!;
    expect(box.style.backgroundImage).toContain('thumb.jpg');
    box.querySelector<HTMLImageElement>('.bl-gallery-picture')!.dispatchEvent(new Event('error'));
    expect(box.classList.contains('bl-media-failed')).toBe(true);
    expect(box.style.backgroundImage).toBe('');
    expect(box.querySelectorAll(':scope > .bl-media-failed-glyph')).toHaveLength(1);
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
    land();
    const root = document.querySelector<HTMLElement>('.bl-gallery')!;
    // One picture: no indicator, no arrows; its alt text is the caption.
    expect((root.querySelector('.bl-gallery-indicator') as HTMLElement).hidden).toBe(true);
    expect((root.querySelector('.bl-gallery-arrows') as HTMLElement).hidden).toBe(true);
    expect(root.querySelector('.bl-gallery-caption-text')!.textContent).toBe('A dog on a beach');
    expect(root.querySelector('img')!.alt).toBe('A dog on a beach');
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    land();
    expect(document.querySelector('.bl-gallery')).toBeNull();
    await flush();
    expect(open()).toBe(false);
    setOpen(true);
    await flush();
    land();
    expect(document.querySelector('.bl-gallery')).not.toBeNull();
    setOpen(false);
    await flush();
    land();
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
    land();
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    land();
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
    land();
    setOpen(false);
    await flush();
    land();
    expect(document.body.style.overflow).toBe('auto');
  } finally {
    dispose();
    app.remove();
    document.body.style.overflow = '';
  }
});

// ---- The flight out of the thumbnail and back into it ---------------------------------------------------------------

const THUMB = 'https://example.test/a-thumb.jpg';
const FULL = 'https://example.test/a.jpg';
/** The fitted picture, 900 by 600 (1.5), in jsdom's 1024 by 768 window. */
const BOX = { width: 900, height: 600 };
const rect = (x: number, y: number, width: number, height: number) =>
  ({ x, y, left: x, top: y, width, height, right: x + width, bottom: y + height }) as DOMRect;

/** `translate(Xpx, Ypx) scale(S)` as numbers. */
function parse(transform: string): { x: number; y: number; scale: number } {
  const m = /translate\((-?[\d.e-]+)px, (-?[\d.e-]+)px\) scale\(([\d.e-]+)\)/.exec(transform);
  if (!m) throw new Error(`not a flight transform: ${transform}`);
  return { x: Number(m[1]), y: Number(m[2]), scale: Number(m[3]) };
}

function withFittedBox(): () => void {
  const width = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetWidth')!;
  const height = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'offsetHeight')!;
  const fitted = (el: HTMLElement, side: 'width' | 'height') =>
    el.classList?.contains('bl-gallery-media') ? BOX[side] : 0;
  Object.defineProperty(HTMLElement.prototype, 'offsetWidth', {
    configurable: true,
    get(this: HTMLElement) {
      return fitted(this, 'width');
    },
  });
  Object.defineProperty(HTMLElement.prototype, 'offsetHeight', {
    configurable: true,
    get(this: HTMLElement) {
      return fitted(this, 'height');
    },
  });
  return () => {
    Object.defineProperty(HTMLElement.prototype, 'offsetWidth', width);
    Object.defineProperty(HTMLElement.prototype, 'offsetHeight', height);
  };
}

test('the picture grows out of the thumbnail pressed, cropped as it is and at its corner, and lands uncropped', async () => {
  reduce = false;
  const restore = withFittedBox();
  const [open, setOpen] = $signal(false);
  const app = host();
  const dispose = mount(
    () =>
      m$fullScreenCover(
        Image(THUMB),
        [open, setOpen] as const,
        m$mediaCorner(Gallery([{ uri: FULL, previewUri: THUMB, aspectRatio: 1.5 }]), '15'),
      ),
    app,
  );
  try {
    const thumb = app.querySelector('img')!;
    // A 200 by 100 thumbnail (2:1, the 3:2 picture cropped top and bottom) 100 in and 400 down.
    thumb.getBoundingClientRect = () => rect(100, 400, 200, 100);
    setOpen(true);
    await flush();
    const stage = document.querySelector<HTMLElement>('.bl-gallery-stage')!;
    // Frame 0, measured once: the picture's middle on the thumbnail's, covering it (200 / 900 wide), clipped to the 2:1 band
    // the thumbnail shows (75 off the top and bottom of 600) with its 15 corner (67.5 in the picture's own px).
    const first = parse(stage.style.transform);
    expect(first.x).toBeCloseTo(200 - 512);
    expect(first.y).toBeCloseTo(450 - 384);
    expect(first.scale).toBeCloseTo(200 / 900);
    expect(stage.style.clipPath).toBe('inset(159px 62px round 67.5px)');
    expect(stage.style.opacity).toBe('1');
    // The picture is on screen once: the thumbnail is hidden under the flight.
    expect(thumb.style.visibility).toBe('hidden');
    // Halfway through the time (ease-out: 7/8 of the way), between the thumbnail and its place.
    jest.advanceTimersByTime(150);
    const mid = parse(stage.style.transform);
    expect(mid.x).toBeGreaterThan(first.x);
    expect(mid.x).toBeLessThan(0);
    expect(mid.scale).toBeGreaterThan(first.scale);
    expect(mid.scale).toBeLessThan(1);
    expect(stage.style.clipPath).toMatch(/^inset\(/);
    land();
    expect(parse(stage.style.transform)).toEqual({ x: 0, y: 0, scale: 1 });
    expect(stage.style.clipPath).toBe('');
    expect(document.querySelector('.bl-gallery')!.classList.contains('bl-gallery-settled')).toBe(
      true,
    );
  } finally {
    dispose();
    app.remove();
    restore();
  }
});

test('a close flies to where the thumbnail is then, and gives it back on the frame the viewer goes', async () => {
  reduce = false;
  const restore = withFittedBox();
  const [open, setOpen] = $signal(false);
  const app = host();
  const dispose = mount(
    () =>
      m$fullScreenCover(
        Image(THUMB),
        [open, setOpen] as const,
        Gallery([{ uri: FULL, previewUri: THUMB, aspectRatio: 1.5 }]),
      ),
    app,
  );
  try {
    const thumb = app.querySelector('img')!;
    thumb.getBoundingClientRect = () => rect(100, 400, 200, 100);
    setOpen(true);
    await flush();
    land();
    // The thumbnail has moved while the viewer was open.
    thumb.getBoundingClientRect = () => rect(300, 100, 200, 100);
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }),
    );
    jest.advanceTimersByTime(250);
    const stage = document.querySelector<HTMLElement>('.bl-gallery-stage')!;
    const frame = parse(stage.style.transform);
    // On the way to the thumbnail's middle now (400, 150), not where it opened from (200, 450): x / y is the new offset's.
    expect(frame.x / frame.y).toBeCloseTo((400 - 512) / (150 - 384));
    expect(frame.scale).toBeLessThan(1);
    expect(stage.style.clipPath).toMatch(/^inset\(/);
    expect(thumb.style.visibility).toBe('hidden');
    land();
    expect(document.querySelector('.bl-gallery')).toBeNull();
    expect(thumb.style.visibility).toBe('');
    await flush();
    expect(open()).toBe(false);
  } finally {
    dispose();
    app.remove();
    restore();
  }
});

test('with its thumbnail off screen a close shrinks and fades at the centre', async () => {
  reduce = false;
  const restore = withFittedBox();
  const [open, setOpen] = $signal(false);
  const app = host();
  const dispose = mount(
    () =>
      m$fullScreenCover(
        Image(THUMB),
        [open, setOpen] as const,
        Gallery([{ uri: FULL, previewUri: THUMB, aspectRatio: 1.5 }]),
      ),
    app,
  );
  try {
    const thumb = app.querySelector('img')!;
    thumb.getBoundingClientRect = () => rect(100, 400, 200, 100);
    setOpen(true);
    await flush();
    land();
    thumb.getBoundingClientRect = () => rect(100, -900, 200, 100);
    setOpen(false);
    await flush();
    jest.advanceTimersByTime(250);
    const stage = document.querySelector<HTMLElement>('.bl-gallery-stage')!;
    const frame = parse(stage.style.transform);
    expect(frame.x).toBe(0);
    expect(frame.y).toBe(0);
    expect(frame.scale).toBeLessThan(1);
    expect(frame.scale).toBeGreaterThan(0.5);
    expect(Number(stage.style.opacity)).toBeLessThan(1);
    expect(stage.style.clipPath).toBe('');
    expect(thumb.style.visibility).toBe('');
    land();
    expect(document.querySelector('.bl-gallery')).toBeNull();
  } finally {
    dispose();
    app.remove();
    restore();
  }
});

test('under reduced motion the viewer only fades, and the thumbnail stays where it is', async () => {
  const restore = withFittedBox();
  const [open, setOpen] = $signal(false);
  const app = host();
  const dispose = mount(
    () =>
      m$fullScreenCover(
        Image(THUMB),
        [open, setOpen] as const,
        Gallery([{ uri: FULL, previewUri: THUMB, aspectRatio: 1.5 }]),
      ),
    app,
  );
  try {
    const thumb = app.querySelector('img')!;
    thumb.getBoundingClientRect = () => rect(100, 400, 200, 100);
    setOpen(true);
    await flush();
    const stage = document.querySelector<HTMLElement>('.bl-gallery-stage')!;
    expect(parse(stage.style.transform)).toEqual({ x: 0, y: 0, scale: 1 });
    expect(stage.style.opacity).toBe('0');
    expect(thumb.style.visibility).toBe('');
    jest.advanceTimersByTime(100);
    expect(parse(stage.style.transform)).toEqual({ x: 0, y: 0, scale: 1 });
    expect(Number(stage.style.opacity)).toBeGreaterThan(0);
    expect(Number(stage.style.opacity)).toBeLessThan(1);
    land();
    expect(stage.style.opacity).toBe('1');
  } finally {
    dispose();
    app.remove();
    restore();
  }
});

test('the frame of a flight: a circle stays a circle, a picture that fits its thumbnail is not cropped', () => {
  const stage = { width: 400, height: 800 };
  const box = { width: 360, height: 360 };
  const avatar = { rect: { x: 20, y: 100, width: 90, height: 90 }, fit: 'cover' as const };
  const still = { x: 0, y: 0, scale: 1 };
  const start = galleryFrame({ stage, box, source: avatar, corner: 'full' }, 0, still);
  expect(start.scale).toBeCloseTo(0.25);
  expect(start.x).toBeCloseTo(65 - 200);
  expect(start.y).toBeCloseTo(145 - 400);
  // The whole square, at half its side: a circle in the picture's own px.
  expect(start.clip).toBe('inset(220px 20px round 180px)');
  expect(galleryFrame({ stage, box, source: avatar, corner: 'full' }, 0.5, still).clip).toBe(
    'inset(220px 20px round 180px)',
  );
  expect(galleryFrame({ stage, box, source: avatar, corner: 'full' }, 1, still)).toEqual({
    x: 0,
    y: 0,
    scale: 1,
    clip: null,
  });
  // A 3:2 picture fitted in a square thumbnail (`contain`): scaled to fit it, nothing clipped off.
  const contain = { rect: { x: 0, y: 0, width: 90, height: 90 }, fit: 'contain' as const };
  const wide = galleryFrame(
    { stage, box: { width: 360, height: 240 }, source: contain, corner: 0 },
    0,
    still,
  );
  expect(wide.scale).toBeCloseTo(0.25);
  expect(wide.clip).toBe('inset(280px 20px round 0px)');
  // No thumbnail: at the centre from the fallback scale, the drag at the far end.
  expect(
    galleryFrame({ stage, box, source: null, corner: 12 }, 0.5, { x: 40, y: 80, scale: 0.8 }, 0.5),
  ).toEqual({ x: 20, y: 40, scale: 0.65, clip: null });
});
