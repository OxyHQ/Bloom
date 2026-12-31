/** @jest-environment jsdom */
// `.defaultScrollAnchor(.bottom)`: a list that starts from its end (a conversation) says so in its first build, so CSS opens it there
// (`nodes.css`: the rows at the foot, `scroll-initial-target` on the end mark, `overflow-anchor` while at the end), and `.onAwayFromBottom`
// is told when its end leaves the view.

import {
  m$defaultScrollAnchor,
  m$onAwayFromBottom,
  m$itemKey,
  m$scrollPosition,
  mount,
  Text,
  VirtualList,
} from '../index';
import { $signal } from '../reactive';
import { STYLESHEET } from '../styles.generated';

beforeEach(() => {
  document.body.innerHTML = '<div id="root"></div>';
});

test('a list that starts from its end is marked so in its first build, at its end', () => {
  mount(
    () =>
      m$defaultScrollAnchor(
        VirtualList(['a', 'b', 'c'], ({ item }) => Text(item)),
        'bottom',
      ),
    document.getElementById('root')!,
  );
  const list = document.querySelector('.bl-vlist') as HTMLElement;
  expect(list.dataset.anchor).toBe('bottom');
  expect(list.hasAttribute('data-at-end')).toBe(true);
  // No script scrolls it there in its first frame: CSS does.
  expect(document.scrollingElement?.scrollTop ?? 0).toBe(0);
});

test('a list that starts from its top is not marked', () => {
  mount(() => VirtualList(['a'], ({ item }) => Text(item)), document.getElementById('root')!);
  expect((document.querySelector('.bl-vlist') as HTMLElement).dataset.anchor).toBeUndefined();
});

test("CSS opens the list at its end and keeps the end the scroll's anchor only while the reader is at it", () => {
  const css = STYLESHEET;
  expect(css).toMatch(/\.bl-vlist\[data-anchor='?bottom'?\]\s*\{\s*justify-content:\s*flex-end/);
  expect(css).toMatch(
    /\.bl-vlist\[data-anchor='?bottom'?\]\s*>\s*\.bl-vlist-end\s*\{[^}]*scroll-initial-target:\s*nearest/,
  );
  expect(css).toMatch(
    /\.bl-vlist\[data-anchor='?bottom'?\]\[data-at-end\]\s*>\s*\.bl-vlist-body\s*>\s*\*\s*\{\s*overflow-anchor:\s*none/,
  );
});

test('.onAwayFromBottom is told when the end leaves the view and comes back', async () => {
  const observers: { callback: IntersectionObserverCallback; target?: Element }[] = [];
  const Real = globalThis.IntersectionObserver;
  globalThis.IntersectionObserver = class {
    private readonly own: { callback: IntersectionObserverCallback; target?: Element };
    constructor(callback: IntersectionObserverCallback) {
      this.own = { callback };
      observers.push(this.own);
    }
    observe(target: Element) {
      if (target.classList.contains('bl-vlist-end')) this.own.target = target;
    }
    disconnect() {}
    unobserve() {}
    takeRecords() {
      return [];
    }
  } as unknown as typeof IntersectionObserver;
  try {
    const told: boolean[] = [];
    mount(
      () =>
        m$onAwayFromBottom(
          m$defaultScrollAnchor(
            VirtualList(['a', 'b'], ({ item }) => Text(item)),
            'bottom',
          ),
          (away: boolean) => told.push(away),
        ),
      document.getElementById('root')!,
    );
    await new Promise((resolve) => setTimeout(resolve, 0));
    const end = observers.find((o) => o.target?.classList.contains('bl-vlist-end'));
    expect(end).toBeDefined();
    const say = (visible: boolean) =>
      end!.callback(
        [{ isIntersecting: visible } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
    say(true);
    say(false);
    say(false);
    say(true);
    expect(told).toEqual([false, true, false]);
    const list = document.querySelector('.bl-vlist') as HTMLElement;
    expect(list.hasAttribute('data-at-end')).toBe(true);
  } finally {
    globalThis.IntersectionObserver = Real;
  }
});

test('resizing a bounded thread follows the end only while its reader is there', async () => {
  const Real = globalThis.ResizeObserver;
  // A list can have both scroll restoration and end anchoring watching its
  // body. A second observer must not overwrite the first observer's request.
  const observers = new Map<
    ResizeObserverCallback,
    Map<Element, ResizeObserverBoxOptions | undefined>
  >();
  globalThis.ResizeObserver = class {
    private boxes = new Map<Element, ResizeObserverBoxOptions | undefined>();
    constructor(private callback: ResizeObserverCallback) {
      observers.set(callback, this.boxes);
    }
    observe(target: Element, options?: ResizeObserverOptions) {
      this.boxes.set(target, options?.box);
    }
    unobserve(target: Element) {
      this.boxes.delete(target);
    }
    disconnect() {
      this.boxes.clear();
    }
  } as typeof ResizeObserver;
  try {
    mount(() => {
      const list = m$defaultScrollAnchor(
        VirtualList(['a', 'b'], ({ item }) => Text(item)),
        'bottom',
      );
      list.style.overflowY = 'auto';
      return list;
    }, document.getElementById('root')!);
    await new Promise((resolve) => setTimeout(resolve, 0));
    const list = document.querySelector<HTMLElement>('.bl-vlist')!;
    const body = list.querySelector('.bl-vlist-body')!;
    const watch = [...observers].find(([, boxes]) => boxes.has(list) && boxes.has(body));
    expect(watch).toBeDefined();
    const [resize, boxes] = watch!;
    // A taller composer changes only the end padding of the list body.
    expect(boxes.get(body)).toBe('border-box');
    Object.defineProperties(list, { scrollHeight: { value: 901 }, clientHeight: { value: 640 } });
    resize([], {} as ResizeObserver);
    expect(list.scrollTop).toBe(261);
    list.removeAttribute('data-at-end');
    list.scrollTop = 77;
    resize([], {} as ResizeObserver);
    expect(list.scrollTop).toBe(77);
  } finally {
    globalThis.ResizeObserver = Real;
  }
});

test('a jump to the last row follows a resize before the intersection observer has fired', async () => {
  const [id, setId] = $signal<string | null>(null);
  const dispose = mount(() => {
    const list = m$scrollPosition(
      m$defaultScrollAnchor(
        m$itemKey(
          VirtualList(['a', 'b'], ({ item }) => Text(item)),
          (key: string) => key,
        ),
        'bottom',
      ),
      { id: [id, (next: string | null) => setId(next)] },
    );
    list.style.overflowY = 'auto';
    return list;
  }, document.getElementById('root')!);
  try {
    await new Promise((resolve) => setTimeout(resolve, 0));
    const list = document.querySelector<HTMLElement>('.bl-vlist')!;
    const last = list.querySelector<HTMLElement>('[data-bl-id="b"]')!;
    Object.defineProperties(list, { scrollHeight: { value: 900 }, clientHeight: { value: 640 } });
    list.removeAttribute('data-at-end');
    last.scrollIntoView = () => {
      list.scrollTop = 260;
    };
    setId('b');
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(list.hasAttribute('data-at-end')).toBe(true);
  } finally {
    dispose();
  }
});
