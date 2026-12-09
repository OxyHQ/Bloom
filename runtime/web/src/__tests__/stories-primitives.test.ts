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
import { Pager } from '../pager';
import { $signal } from '../reactive';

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
    '.bl-layer-at { display: grid; align-self: stretch; justify-self: stretch; min-width: 0; min-height: 0; pointer-events: none; }',
  );
  expect(css).toContain('.bl-layer-at > * { grid-area: 2 / 2; pointer-events: auto; }');
  const stack = ZStack(Text('Under'), layer);
  expect(stack.lastElementChild).toBe(layer);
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

test('a full-screen sheet is the window, edge to edge, with no grip', () => {
  expect(dialogCss).toContain('.bl-sheet-root.bl-sheet-full { padding: 0; align-items: stretch; }');
  expect(dialogCss).toContain('.bl-sheet-root.bl-sheet-full .bl-sheet-grip { display: none; }');
  expect(dialogCss).toContain('border-radius: 0; border-width: 0; box-shadow: none;');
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
