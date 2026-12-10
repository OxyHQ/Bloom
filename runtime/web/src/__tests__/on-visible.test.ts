/** @jest-environment jsdom */
// `.onVisible` on the DOM (`geometry.ts`): one `IntersectionObserver` per threshold, a view told `true` once the share it asks for
// is on screen and `false` once it is not or it goes. jsdom has no observer: a stand-in records what is observed and is driven by hand.

import { mount } from '../core';
import { m$onVisible } from '../geometry';
import { Text, VStack } from '../nodes';
import { $signal } from '../reactive';

const observers: FakeObserver[] = [];

class FakeObserver {
  readonly observed = new Set<Element>();
  constructor(
    readonly callback: IntersectionObserverCallback,
    readonly options: IntersectionObserverInit,
  ) {
    observers.push(this);
  }
  observe(target: Element) {
    this.observed.add(target);
  }
  unobserve(target: Element) {
    this.observed.delete(target);
  }
  disconnect() {
    this.observed.clear();
  }
  /** The browser's report that `target` is `ratio` on screen. */
  report(target: Element, ratio: number) {
    this.callback(
      [
        {
          target,
          intersectionRatio: ratio,
          isIntersecting: ratio > 0,
        } as IntersectionObserverEntry,
      ],
      this as unknown as IntersectionObserver,
    );
  }
}

beforeAll(() => {
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = FakeObserver;
});

function mounted(build: () => unknown) {
  const host = document.body.appendChild(document.createElement('div'));
  const stop = mount(build as never, host);
  return {
    view: host.firstElementChild as HTMLElement,
    dispose: () => {
      stop();
      host.remove();
    },
  };
}

const observerOf = (threshold: number) => observers.find((o) => o.options.threshold === threshold);

test('a view is told it is visible once half of it is on screen, and hidden once it is not', () => {
  const told: boolean[] = [];
  const { view, dispose } = mounted(() =>
    m$onVisible(VStack(Text('post')), (v: boolean) => told.push(v)),
  );
  const observer = observerOf(0.5);
  expect(observer?.observed.has(view)).toBe(true);
  observer?.report(view, 0.3);
  expect(told).toEqual([]);
  observer?.report(view, 0.5);
  observer?.report(view, 0.9);
  expect(told).toEqual([true]);
  observer?.report(view, 0.2);
  expect(told).toEqual([true, false]);
  dispose();
  expect(told).toEqual([true, false]);
});

test('a view that goes while it is on screen is told it is hidden, and is no longer observed', () => {
  const told: boolean[] = [];
  const { view, dispose } = mounted(() =>
    m$onVisible(VStack(Text('post')), 0.6, (v: boolean) => told.push(v)),
  );
  const observer = observerOf(0.6);
  observer?.report(view, 0.7);
  expect(told).toEqual([true]);
  dispose();
  expect(told).toEqual([true, false]);
  expect(observer?.observed.has(view)).toBe(false);
});

test('views of one threshold share one observer, and a changed threshold moves the view to its own', async () => {
  const before = observers.length;
  const [share, setShare] = $signal(0.25);
  const a = mounted(() => m$onVisible(VStack(Text('a')), share, () => {}));
  const b = mounted(() => m$onVisible(VStack(Text('b')), 0.25, () => {}));
  expect(observers.length - before).toBe(1);
  setShare(0.75);
  await Promise.resolve();
  expect(observerOf(0.25)?.observed.has(a.view)).toBe(false);
  expect(observerOf(0.75)?.observed.has(a.view)).toBe(true);
  expect(observerOf(0.25)?.observed.has(b.view)).toBe(true);
  a.dispose();
  b.dispose();
});
