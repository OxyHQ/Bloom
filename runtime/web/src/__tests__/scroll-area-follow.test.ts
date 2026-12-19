/** @jest-environment jsdom */
// A ScrollArea that follows its end (`.defaultScrollAnchor(.bottom)`, `.onAwayFromBottom`, `.scrollToEnd`), as a list's: an end mark after the
// content that the stylesheet anchors and the browser's observer watches; jsdom has neither, so the observer is one the test drives.

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  m$defaultScrollAnchor,
  m$onAwayFromBottom,
  m$scrollToEnd,
  mount,
  ScrollArea,
  Text,
} from '../index';
import { $signal } from '../reactive';

let report: ((visible: boolean) => void) | undefined;
class FakeObserver {
  constructor(private readonly run: (entries: { isIntersecting: boolean }[]) => void) {
    report = (visible) => this.run([{ isIntersecting: visible }]);
  }
  observe(): void {}
  disconnect(): void {}
}

beforeEach(() => {
  (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = FakeObserver;
});

function mounted(build: () => unknown): { host: HTMLElement; dispose: () => void } {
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

test('anchored at its end, the area ends in a mark and starts at it', () => {
  const { host, dispose } = mounted(() =>
    m$defaultScrollAnchor(ScrollArea(Text('line 1')), 'bottom'),
  );
  const area = host.querySelector('.bl-scroll-area') as HTMLElement;
  expect(area.dataset.anchor).toBe('bottom');
  expect(area.hasAttribute('data-at-end')).toBe(true);
  expect(area.lastElementChild?.classList.contains('bl-scroll-end')).toBe(true);
  dispose();
});

test('it says when its end leaves its view and comes back, once per change', () => {
  const told: boolean[] = [];
  const { host, dispose } = mounted(() =>
    m$onAwayFromBottom(
      m$defaultScrollAnchor(ScrollArea(Text('output')), 'bottom'),
      (away: boolean) => told.push(away),
    ),
  );
  const area = host.querySelector('.bl-scroll-area') as HTMLElement;
  report?.(true);
  report?.(false);
  report?.(false);
  expect(told).toEqual([false, true]);
  expect(area.hasAttribute('data-at-end')).toBe(false);
  report?.(true);
  expect(told).toEqual([false, true, false]);
  expect(area.hasAttribute('data-at-end')).toBe(true);
  dispose();
});

test('a request to go to its end brings the mark into view and is written back', () => {
  const [jump, setJump] = $signal(false);
  const seen: boolean[] = [];
  const { host, dispose } = mounted(() =>
    m$scrollToEnd(ScrollArea(Text('output')), [
      jump,
      (on: boolean) => (seen.push(on), setJump(on)),
    ]),
  );
  const mark = host.querySelector('.bl-scroll-end') as HTMLElement;
  const into = jest.fn();
  mark.scrollIntoView = into;
  setJump(true);
  return new Promise<void>((resolve) =>
    setTimeout(() => {
      expect(into).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
      expect(seen).toContain(false);
      dispose();
      resolve();
    }, 0),
  );
});

test('the stylesheet anchors the mark while the end is in view, the content otherwise', () => {
  const css = readFileSync(join(__dirname, '..', 'nodes.css'), 'utf8');
  expect(css).toContain(
    '.bl-scroll-area[data-anchor="bottom"][data-at-end] > :not(.bl-scroll-end) {\n  overflow-anchor: none;',
  );
  expect(css).toContain(
    '.bl-scroll-area[data-anchor="bottom"] > .bl-scroll-end {\n  overflow-anchor: auto;',
  );
});
