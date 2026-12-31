/** @jest-environment jsdom */
// A VirtualList keeps what it draws only for the rows near the screen: a row the observer reports far gives its content back (its nodes and its
// computations) and holds the height the observer reported; one that comes near draws again, a few a frame; a page of rows the app read draws as the
// window reaches it, while a row or two (a chat's new message) draws before the frame. A pinned row and one holding the focus keep theirs. The browser's
// observer is played by the test, as the Pixel's Chrome would report.

import { $signal, $state, m$itemKey, mount, Text, VirtualList } from '../index';
import { $derive, onCleanup } from '../reactive';

type Report = { target: Element; isIntersecting: boolean; boundingClientRect: { height: number } };
let observers: {
  callback: (entries: Report[]) => void;
  targets: Set<Element>;
  options?: IntersectionObserverInit;
}[] = [];
class FakeIntersectionObserver {
  private readonly entry;
  constructor(callback: (entries: Report[]) => void, options?: IntersectionObserverInit) {
    this.entry = { callback, targets: new Set<Element>(), options };
    observers.push(this.entry);
  }
  observe(target: Element) {
    this.entry.targets.add(target);
  }
  unobserve(target: Element) {
    this.entry.targets.delete(target);
  }
  disconnect() {
    this.entry.targets.clear();
  }
}

/** The window's observer (the one with the window's margin), telling it where `rows` are. */
const report = (rows: Element[], near: boolean, height = 120) => {
  const window = observers.find((o) => o.options?.rootMargin === '200%');
  if (!window) throw new Error('no window observer');
  window.callback(
    rows
      .filter((row) => window.targets.has(row))
      .map((target) => ({ target, isIntersecting: near, boundingClientRect: { height } })),
  );
};

let frames: FrameRequestCallback[] = [];
/** The clock the frame budget is read on; a row that takes time to build moves it. */
let clock = 0;
// A frame draws the waiting rows that fit its time budget, read on the clock. The test plays the frames, and the clock with them: no time passes
// inside one, so what a frame draws does not depend on how busy the machine running the test is.
const frame = () => {
  const run = frames;
  frames = [];
  for (const f of run) f(0);
};

beforeEach(() => {
  observers = [];
  frames = [];
  (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver =
    FakeIntersectionObserver;
  globalThis.requestAnimationFrame = ((f: FrameRequestCallback) => frames.push(f)) as never;
  clock = 0;
  jest.spyOn(performance, 'now').mockImplementation(() => clock);
  document.body.innerHTML = '<div id="root"></div>';
});

afterEach(() => {
  jest.restoreAllMocks();
  delete (globalThis as { IntersectionObserver?: unknown }).IntersectionObserver;
});

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("a VirtualList's window", () => {
  it('gives a far row its content back at the height it had, and draws it again when it comes near', async () => {
    const released: string[] = [];
    const root = document.getElementById('root')!;
    mount(
      () =>
        VirtualList(['a', 'b', 'c'], ({ item }) => {
          onCleanup(() => released.push(item));
          return Text(`row ${item}`);
        }),
      root,
    );
    await settle();
    const rows = [...root.querySelectorAll<HTMLElement>('.bl-vlist-row')];
    // The first screen is drawn in its build, as it always was.
    expect(rows.map((r) => r.textContent)).toEqual(['row a', 'row b', 'row c']);
    report([rows[2]!], false, 140);
    expect(rows[2]!.textContent).toBe('');
    expect(rows[2]!.style.height).toBe('140px');
    expect(released).toEqual(['c']);
    report([rows[2]!], true);
    expect(rows[2]!.textContent).toBe('');
    frame();
    expect(rows[2]!.textContent).toBe('row c');
    expect(rows[2]!.style.height).toBe('');
  });

  it("holds a page of rows the app read at the rows' height and draws them as the window reaches them; one new row at once", async () => {
    const [items, setItems] = $signal(['a', 'b']);
    const root = document.getElementById('root')!;
    mount(() => VirtualList(items, ({ item }) => Text(item)), root);
    await settle();
    const first = [...root.querySelectorAll<HTMLElement>('.bl-vlist-row')];
    report(first, false, 100);
    report(first, true);
    frame();
    const page = Array.from({ length: 10 }, (_, i) => `p${i}`);
    setItems(['a', 'b', ...page]);
    await settle();
    const rows = [...root.querySelectorAll<HTMLElement>('.bl-vlist-row')];
    expect(rows).toHaveLength(12);
    const fresh = rows.slice(2);
    expect(fresh.every((r) => r.textContent === '' && r.style.height === '100px')).toBe(true);
    report(fresh.slice(0, 3), true);
    frame();
    expect(fresh.slice(0, 3).map((r) => r.textContent)).toEqual(['p0', 'p1', 'p2']);
    expect(fresh[3]!.textContent).toBe('');
    // A chat's new message: drawn before the frame.
    setItems(['a', 'b', ...page, 'new']);
    await settle();
    expect(root.querySelector('.bl-vlist-body')!.lastElementChild!.textContent).toBe('new');
  });

  it('draws in a frame the rows that fit its time budget, and the rest in the frames after', async () => {
    const [items, setItems] = $signal(['a', 'b']);
    const root = document.getElementById('root')!;
    // Each row takes 4 ms to build: a frame's 6 ms hold two.
    mount(
      () =>
        VirtualList(items, ({ item }) => {
          clock += 4;
          return Text(item);
        }),
      root,
    );
    await settle();
    const first = [...root.querySelectorAll<HTMLElement>('.bl-vlist-row')];
    report(first, false, 100);
    report(first, true);
    frame();
    const page = Array.from({ length: 6 }, (_, i) => `p${i}`);
    setItems(['a', 'b', ...page]);
    await settle();
    const fresh = [...root.querySelectorAll<HTMLElement>('.bl-vlist-row')].slice(2);
    report(fresh, true);
    const drawn = () => fresh.map((r) => r.textContent);
    frame();
    expect(drawn()).toEqual(['p0', 'p1', '', '', '', '']);
    frame();
    expect(drawn()).toEqual(['p0', 'p1', 'p2', 'p3', '', '']);
    frame();
    expect(drawn()).toEqual(['p0', 'p1', 'p2', 'p3', 'p4', 'p5']);
  });

  it("keeps a row's @State for its key when it draws again, and none of a row that left", async () => {
    const [items, setItems] = $signal(['a', 'b']);
    const root = document.getElementById('root')!;
    mount(
      () =>
        VirtualList(items, ({ item }) => {
          // A post's "Show more", opened, and a second state of the same name in the same row.
          const [open, setOpen] = $state('open:boolean', false);
          const [other] = $state('open:boolean', 'second');
          const label = Text($derive(() => `${item} ${open() ? 'open' : 'closed'} ${other()}`));
          (label as HTMLElement).onclick = () => setOpen(true);
          return label;
        }),
      root,
    );
    await settle();
    const rows = () => [...root.querySelectorAll<HTMLElement>('.bl-vlist-row')];
    (rows()[1]!.firstElementChild as HTMLElement).click();
    await settle();
    expect(rows()[1]!.textContent).toBe('b open second');
    report([rows()[1]!], false);
    expect(rows()[1]!.textContent).toBe('');
    report([rows()[1]!], true);
    frame();
    await settle();
    expect(rows().map((r) => r.textContent)).toEqual(['a closed second', 'b open second']);
    // A row whose key left the list and came back starts again.
    setItems(['a']);
    await settle();
    setItems(['a', 'b']);
    await settle();
    frame();
    expect(rows()[1]!.textContent).toBe('b closed second');
  });

  it('keeps keyed state across live edits and defers offscreen content until it returns', async () => {
    const [items, setItems] = $signal([{ id: 'a', title: 'Initial' }]);
    const host = document.getElementById('root')!;
    const released = jest.fn();
    mount(
      (() =>
        m$itemKey(
          VirtualList(items, ({ item }) => {
            const [open, setOpen] = $state('open:boolean', false);
            const label = Text($derive(() => `${item.title} ${open() ? 'open' : 'closed'}`));
            (label as HTMLElement).onclick = () => setOpen(true);
            onCleanup(released);
            return label;
          }),
          (item: { id: string }) => item.id,
        )) as never,
      host,
    );
    await settle();
    const row = host.querySelector<HTMLElement>('.bl-vlist-row')!;
    (row.firstElementChild as HTMLElement).click();
    await settle();
    setItems([{ id: 'a', title: 'Updated' }]);
    await settle();
    expect(row.textContent).toBe('Updated open');
    expect(released).toHaveBeenCalledTimes(1);
    report([row], false);
    setItems([{ id: 'a', title: 'Latest' }]);
    await settle();
    expect(row.textContent).toBe('');
    expect(released).toHaveBeenCalledTimes(2);
    report([row], true);
    frame();
    await settle();
    expect(row.textContent).toBe('Latest open');
  });

  it('keeps the content of a row holding the focus', async () => {
    const root = document.getElementById('root')!;
    mount(
      () =>
        VirtualList(['a'], () => {
          const input = document.createElement('input');
          return input;
        }),
      root,
    );
    await settle();
    const row = root.querySelector<HTMLElement>('.bl-vlist-row')!;
    row.querySelector('input')!.focus();
    report([row], false);
    expect(row.querySelector('input')).not.toBeNull();
  });
});
