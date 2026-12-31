/** @jest-environment jsdom */
// The generic pieces BloomSocial's stories are drawn with: a meter that fills over a time and pauses in place (`.timer`, `.paused`,
// `.onComplete`), a press told as it goes down and up (`.onPressingChanged`), a layer placed by a fraction of its stack
// (`.layerAlignment`), a pager (`Pager`, `.pageTransition`) and a sheet that is the whole window (`.sizing(.fullScreen)`). jsdom
// has no layout or animation clock: the state each one writes is what is checked here; the turn and the fill are measured on a device.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { mount } from '../core';
import { Meter, ProgressBar } from '../display';
import { m$layerAlignment, m$onPressingChanged } from '../gestures';
import {
  m$aspectRatio,
  m$frame,
  m$onComplete,
  m$pageTransition,
  m$paused,
  m$timer,
} from '../modifiers';
import { Text, ZStack } from '../nodes';
import { Pager, PagerPages } from '../pager';
import { $r, $signal } from '../reactive';

const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8').replace(/\s+/g, ' ');
const dialogCss = readFileSync(join(__dirname, '..', 'dialog.css'), 'utf8').replace(/\s+/g, ' ');
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// jsdom has no PointerEvent: a mouse event with a pointer's id and primacy stands in.
class TestPointerEvent extends MouseEvent {
  readonly pointerId: number;
  readonly isPrimary: boolean;
  constructor(type: string, init: MouseEventInit & { pointerId?: number; isPrimary?: boolean }) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1;
    this.isPrimary = init.isPrimary ?? true;
  }
}

test('a timed meter fills over its length, holds while paused and says when it is full', async () => {
  const [paused, setPaused] = $signal(false);
  let done = 0;
  const app = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    () => m$onComplete(m$paused(m$timer(ProgressBar(0, 1), 5000), paused), () => (done += 1)),
    app,
  );
  try {
    const bar = app.querySelector<HTMLElement>('.bl-meter')!;
    const fill = bar.firstElementChild as HTMLElement;
    expect(bar.classList.contains('bl-meter-timed')).toBe(true);
    expect(fill.style.animationDuration).toBe('5000ms');
    expect(fill.style.animationPlayState).toBe('running');
    setPaused(true);
    await flush();
    expect(fill.style.animationPlayState).toBe('paused');
    setPaused(false);
    await flush();
    expect(fill.style.animationPlayState).toBe('running');
    // The fill's own end is the bar's.
    fill.dispatchEvent(
      Object.assign(new Event('animationend'), { animationName: 'bl-meter-timer' }),
    );
    fill.dispatchEvent(
      Object.assign(new Event('animationend'), { animationName: 'something-else' }),
    );
    expect(done).toBe(1);
  } finally {
    dispose();
    app.remove();
  }
});

test('a timed meter with no length yet waits empty, and starts once it has one', async () => {
  const [length, setLength] = $signal(0);
  const bar = m$timer(Meter(0, 1), length);
  const fill = bar.firstElementChild as HTMLElement;
  expect(bar.classList.contains('bl-meter-waiting')).toBe(true);
  expect(fill.style.animationPlayState).toBe('paused');
  setLength(12_500);
  await flush();
  expect(bar.classList.contains('bl-meter-waiting')).toBe(false);
  expect(fill.style.animationDuration).toBe('12500ms');
  expect(fill.style.animationPlayState).toBe('running');
});

test('the timed fill is a compositor scale, held in place by the play state', () => {
  expect(css).toContain(
    '.bl-meter-timed > .bl-meter-fill { width: 100% !important; transform-origin: left center; animation: bl-meter-timer 1ms linear forwards; }',
  );
  expect(css).toContain(
    '@keyframes bl-meter-timer { from { transform: scaleX(0); } to { transform: scaleX(1); } }',
  );
});

test('a press is told as it goes down and as it is let go, anywhere, and once more if the view goes while held', () => {
  const told: boolean[] = [];
  const app = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    () => m$onPressingChanged(Text('Hold'), (pressing) => told.push(pressing)),
    app,
  );
  const view = app.querySelector<HTMLElement>('.bl-pressing')!;
  const pointer = (type: string, target: EventTarget, id = 1) =>
    target.dispatchEvent(
      new TestPointerEvent(type, { bubbles: true, isPrimary: true, button: 0, pointerId: id }),
    );
  pointer('pointerdown', view);
  pointer('pointerup', document, 2);
  expect(told).toEqual([true]);
  pointer('pointerup', document);
  expect(told).toEqual([true, false]);
  pointer('pointerdown', view);
  pointer('pointercancel', document);
  expect(told).toEqual([true, false, true, false]);
  pointer('pointerdown', view);
  dispose();
  app.remove();
  expect(told).toEqual([true, false, true, false, true, false]);
});

test('a layer at a fraction of its stack splits the free room by it and takes no press of its own', () => {
  const layer = m$layerAlignment(Text('Sticker'), { x: 0.25, y: 0.75 });
  expect(layer.classList.contains('bl-layer-at')).toBe(true);
  expect(layer.style.gridTemplateColumns).toBe('0.25fr auto 0.75fr');
  expect(layer.style.gridTemplateRows).toBe('0.75fr auto 0.25fr');
  const clamped = m$layerAlignment(Text('Edge'), { x: 3, y: -1 });
  expect(clamped.style.gridTemplateColumns).toBe('1fr auto 0fr');
  expect(clamped.style.gridTemplateRows).toBe('0fr auto 1fr');
  expect(css).toContain(
    '.bl-layer-at { position: relative; display: grid; align-self: stretch; justify-self: stretch; min-width: 0; min-height: 0; pointer-events: none; }',
  );
  expect(css).toContain('.bl-layer-at > * { grid-area: 2 / 2; pointer-events: auto; }');
  const stack = ZStack(Text('Under'), layer);
  expect(stack.lastElementChild).toBe(layer);
});

test("a layer's view as wide as a share of the stack takes that share of the stack, not of its column", async () => {
  // A shared post's card, 45 % of the story's frame, placed by fractions: the share is told to the stylesheet.
  const card = m$frame(Text('Card'), { width: '45%' });
  expect(card.style.width).toBe('45%');
  expect(card.classList.contains('bl-share-w')).toBe(true);
  expect(card.style.getPropertyValue('--bl-share-w')).toBe('45');
  const layer = m$layerAlignment(card, { x: 0.6, y: 0.3 });
  expect(layer.firstElementChild).toBe(card);
  // Its column is the share of the layer (the stack's width), the room on either side split by the fraction; the card fills its column.
  expect(layer.style.gridTemplateColumns).toBe('0.6fr 45% 0.4fr');
  expect(layer.style.gridTemplateRows).toBe('0.3fr auto 0.7fr');
  expect(css).toContain('.bl-layer-at > .bl-share-w { width: 100% !important; }');
  // A share that changes after the card is placed gives it its column again.
  const [width, setWidth] = $signal('45%');
  const moving = m$frame(
    Text('Card'),
    $r(() => ({ width: width() })),
  );
  const placed = m$layerAlignment(moving, { x: 1, y: 0 });
  expect(placed.style.gridTemplateColumns).toBe('1fr 45% 0fr');
  setWidth('60%');
  await flush();
  expect(placed.style.gridTemplateColumns).toBe('1fr 60% 0fr');
  // The whole of it, a length or a token is no share: a fraction token is.
  expect(m$frame(Text('All'), { width: 'full' }).classList.contains('bl-share-w')).toBe(false);
  expect(m$frame(Text('Points'), 120).classList.contains('bl-share-w')).toBe(false);
  const third = m$frame(Text('Third'), '1/3');
  expect(third.classList.contains('bl-share-w')).toBe(true);
  expect(third.style.getPropertyValue('--bl-share-w')).toBe('33.333333');
});

test('a pager holds its pages and a snap mark for each, and takes its turn', async () => {
  const [page, setPage] = $signal(1);
  const app = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    () =>
      m$pageTransition(Pager([page, setPage] as const, Text('A'), Text('B'), Text('C')), 'cube'),
    app,
  );
  try {
    const pager = app.querySelector<HTMLElement>('.bl-pager')!;
    await flush();
    expect(pager.dataset.transition).toBe('cube');
    expect(pager.getAttribute('aria-roledescription')).toBe('carousel');
    expect(pager.querySelectorAll(':scope > .bl-pager-rail > .bl-pager-mark').length).toBe(3);
    expect(pager.lastElementChild!.classList.contains('bl-pager-rail')).toBe(true);
    // A swipe that settles on another page writes it (jsdom lays nothing out: the pager is given a width and a scroll).
    Object.defineProperty(pager, 'clientWidth', { configurable: true, value: 400 });
    pager.scrollLeft = 800;
    pager.dispatchEvent(new Event('scroll'));
    pager.dispatchEvent(new Event('scrollend'));
    await new Promise((resolve) => setTimeout(resolve, 150));
    expect(page()).toBe(2);
  } finally {
    dispose();
    app.remove();
  }
});

test('a pager of a count draws only the pages near the one in front, and holds the others empty', async () => {
  const [page, setPage] = $signal(0);
  const [count, setCount] = $signal(5);
  const [name, setName] = $signal('Ada');
  const drawn: number[] = [];
  const app = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    () =>
      PagerPages([page, setPage] as const, count, (index) => {
        drawn.push(index);
        // A page that reads state is drawn again when it changes (a person whose stories came).
        return index === 0 ? Text(`${name()} ${index}`) : Text(`Person ${index}`);
      }),
    app,
  );
  try {
    const pager = app.querySelector<HTMLElement>('.bl-pager')!;
    const pages = () => [...pager.querySelectorAll<HTMLElement>(':scope > .bl-pager-page')];
    const words = () => pages().map((p) => p.textContent);
    await flush();
    // A box for every page, before the rail; only the one in front and its neighbour are drawn.
    expect(pages().length).toBe(5);
    expect(pager.lastElementChild!.classList.contains('bl-pager-rail')).toBe(true);
    expect(pager.querySelectorAll(':scope > .bl-pager-rail > .bl-pager-mark').length).toBe(5);
    expect(words()).toEqual(['Ada 0', 'Person 1', '', '', '']);
    expect(drawn.sort()).toEqual([0, 1]);
    setName('Grace');
    await flush();
    expect(words()[0]).toBe('Grace 0');
    // Turned to the fourth: its neighbours are drawn, the first two let go.
    setPage(3);
    await flush();
    expect(words()).toEqual(['', '', 'Person 2', 'Person 3', 'Person 4']);
    // Fewer pages: the boxes past the count go.
    setCount(4);
    await flush();
    expect(words()).toEqual(['', '', 'Person 2', 'Person 3']);
    expect(css).toContain(
      '.bl-pager-page { display: grid; grid-template: minmax(0, 1fr) / minmax(0, 1fr); min-height: 0; }',
    );
  } finally {
    dispose();
    app.remove();
  }
});

test('a page written to the binding is turned to as a swipe turns: smoothly, the pages near it kept as they were drawn', async () => {
  // jsdom lays nothing out and has no ResizeObserver: the pager is given a width and its pages their places, and its size is told once.
  const told: Array<() => void> = [];
  const win = window as unknown as { ResizeObserver?: unknown };
  const before = win.ResizeObserver;
  win.ResizeObserver = class {
    constructor(callback: () => void) {
      told.push(callback);
    }
    observe() {}
    disconnect() {}
  };
  const [page, setPage] = $signal(0);
  const built: number[] = [];
  const app = document.body.appendChild(document.createElement('div'));
  const dispose = mount(
    () =>
      PagerPages([page, setPage] as const, 4, (index) => {
        built.push(index);
        return Text(`Person ${index}`);
      }),
    app,
  );
  try {
    const pager = app.querySelector<HTMLElement>('.bl-pager')!;
    const pages = () => [...pager.querySelectorAll<HTMLElement>(':scope > .bl-pager-page')];
    Object.defineProperty(pager, 'clientWidth', { configurable: true, value: 400 });
    pages().forEach((box, index) =>
      Object.defineProperty(box, 'offsetLeft', { configurable: true, value: index * 400 }),
    );
    const scrolls: ScrollToOptions[] = [];
    pager.scrollTo = ((options: ScrollToOptions) => {
      scrolls.push(options);
      pager.scrollLeft = options.left ?? 0;
    }) as typeof pager.scrollTo;
    for (const tell of told) tell();
    await flush();
    const next = pages()[1]!.firstElementChild;
    built.length = 0;
    // The end of a person's stories (or a tap past their last, or a key) writes the next person: the pager scrolls to them smoothly,
    // so the cube turns as under a finger, and the page turned to is the one already drawn, never built again blank as it turns.
    setPage(1);
    await flush();
    expect(scrolls.at(-1)).toEqual({ left: 400, behavior: 'smooth' });
    expect(pages()[1]!.firstElementChild).toBe(next);
    expect(built).toEqual([2]);
    // The scroll it started settling is not a swipe: the binding stays as written.
    pager.dispatchEvent(new Event('scrollend'));
    await flush();
    expect(page()).toBe(1);
  } finally {
    dispose();
    app.remove();
    win.ResizeObserver = before;
  }
});

test('the pager snaps to its rail, not to its turned pages, and a cube fades under reduced motion', () => {
  expect(css).toContain('.bl-pager { display: flex; flex-direction: row;');
  expect(css).toContain('scroll-snap-type: x mandatory;');
  expect(css).toContain('touch-action: pan-x;');
  expect(css).toContain(
    '.bl-pager-mark { flex: 1 1 0; scroll-snap-align: start; scroll-snap-stop: always; }',
  );
  expect(css).toContain('animation-timeline: view(inline);');
  expect(css).toContain(
    '@media (prefers-reduced-motion: reduce) { .bl-pager[data-transition="cube"] > :not(.bl-pager-rail) { animation-name: bl-pager-fade; } }',
  );
});

test('a full-screen sheet is the window, edge to edge (its grabber hidden by the sheet, `sheet-toolbar.test.ts`)', () => {
  expect(dialogCss).toContain('.bl-sheet-root.bl-sheet-full { padding: 0; align-items: stretch; }');
  expect(dialogCss).toContain('border-radius: 0; padding-bottom: 0;');
});

test('a view as tall as its room with a ratio takes its width from it, not from a child across it', () => {
  const card = ZStack(m$frame(Text('Picture'), { width: 'full', height: 'full' }));
  expect(card.classList.contains('bl-wide')).toBe(true);
  const sized = m$aspectRatio(m$frame(card, { height: 'full' }), 0.5625);
  expect(sized.style.aspectRatio).toBe('0.5625');
  expect(sized.classList.contains('bl-wide')).toBe(false);
  expect(sized.classList.contains('bl-w')).toBe(true);
  // Across its row, the ratio leaves the width alone.
  const across = m$aspectRatio(m$frame(ZStack(Text('Video')), { width: 'full' }), 16 / 9);
  expect(across.classList.contains('bl-w')).toBe(false);
});

test('a view across its row with a ratio is as tall as the ratio says, never as tall as its room', () => {
  // A card's picture: a box across the card at 16:9, the image in it filling it.
  const picture = ZStack(m$frame(Text('Picture'), { width: 'full', height: 'full' }));
  expect(picture.classList.contains('bl-tall')).toBe(true);
  const sized = m$aspectRatio(m$frame(picture, { width: 'full' }), 16 / 9);
  expect(sized.classList.contains('bl-tall')).toBe(false);
  expect(sized.classList.contains('bl-own-h')).toBe(true);
});
