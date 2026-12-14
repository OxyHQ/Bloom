/** @jest-environment jsdom */
// A list too short to leave its end's reach (a feed's first page of two posts, a page that brought no row) is never scrolled to its end, so the browser's observer of the mark at its
// foot says where the mark is only when it starts observing it. If that is while the app has no handler (a feed's next page is none while a read is in flight), the end was
// never asked about again: the reader saw two posts and scrolling did nothing. The handler coming back, or the rows changing, puts the observer in front of the mark again.

import { $r, $signal, m$onEndReached, mount, Text, VirtualList } from '../index';

// The list puts its end mark in the page a few microtasks after it is mounted, and the observer tells its place a microtask after that.
const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve();
};

/** An observer as a browser's: it tells where its target is when it starts to observe it, and then only when `move` changes it. */
function observers(intersecting: () => boolean) {
  const live = new Set<{ callback: IntersectionObserverCallback; targets: Set<Element> }>();
  const original = (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = class {
    private readonly self: { callback: IntersectionObserverCallback; targets: Set<Element> };
    private readonly end: boolean;
    constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
      // The end's observer (the list's window of rows has one of its own, with its own margin).
      this.end = options?.rootMargin?.endsWith('px 0px') ?? false;
      this.self = { callback, targets: new Set() };
      if (this.end) live.add(this.self);
    }
    observe(target: Element) {
      if (!this.end) return;
      this.self.targets.add(target);
      queueMicrotask(() => {
        if (this.self.targets.has(target))
          this.self.callback(
            [{ isIntersecting: intersecting() } as IntersectionObserverEntry],
            this as unknown as IntersectionObserver,
          );
      });
    }
    unobserve(target: Element) {
      this.self.targets.delete(target);
    }
    disconnect() {
      this.self.targets.clear();
      live.delete(this.self);
    }
  };
  return () => {
    (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver = original;
  };
}

describe('a list whose end stays in reach', () => {
  it('asks for the next page once its handler is there, and again when a page that brought no row has landed', async () => {
    const restore = observers(() => true);
    try {
      const [items, setItems] = $signal(['strip', 'one', 'two']);
      const [ready, setReady] = $signal(false);
      const more = jest.fn();
      const host = document.createElement('div');
      document.body.appendChild(host);
      const dispose = mount(
        (() =>
          m$onEndReached(
            VirtualList(items, ({ item }) => Text(item)),
            $r(() => (ready() ? more : undefined)) as unknown as () => unknown,
          )) as never,
        host,
      );
      await flush();
      // The first page is being read: there is no handler, and nothing is asked.
      expect(more).not.toHaveBeenCalled();
      // It landed. Nothing moved, so the browser says nothing more; the handler's arrival asks.
      setReady(true);
      await flush();
      expect(more).toHaveBeenCalledTimes(1);
      // The next page is being read, and lands with no row the list did not have (every post of it was drawn already): the end is still in reach.
      setReady(false);
      await flush();
      setReady(true);
      await flush();
      expect(more).toHaveBeenCalledTimes(2);
      // A page that brought rows is asked about once more, not repeatedly.
      setReady(false);
      setItems(['strip', 'one', 'two', 'three']);
      await flush();
      expect(more).toHaveBeenCalledTimes(2);
      setReady(true);
      await flush();
      expect(more).toHaveBeenCalledTimes(3);
      dispose();
      host.remove();
    } finally {
      restore();
    }
  });

  it('asks for rows added to a list that had its handler already', async () => {
    const restore = observers(() => true);
    try {
      const [items, setItems] = $signal(['a']);
      const more = jest.fn();
      const host = document.createElement('div');
      document.body.appendChild(host);
      const dispose = mount(
        (() =>
          m$onEndReached(
            VirtualList(items, ({ item }) => Text(item)),
            more,
          )) as never,
        host,
      );
      await flush();
      expect(more).toHaveBeenCalledTimes(1);
      // The page brought two rows: the end is still in reach, so the next page is asked for without a scroll.
      setItems(['a', 'b', 'c']);
      await flush();
      await flush();
      expect(more).toHaveBeenCalledTimes(2);
      dispose();
      host.remove();
    } finally {
      restore();
    }
  });
});
