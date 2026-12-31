/** @jest-environment jsdom */
// Back and Forward put every scroller of a screen where the person left it (`scroll-restoration.ts`): the document in a single column, a box of a bounded panel (each panel with its own
// history), and a VirtualList, whose rows are only estimated until they are seen. jsdom lays nothing out: a scroller here is a fake that holds what its content allows (`limit`), and the
// rows of a list sit where the test's `heights` put them, so what is asserted is what is read when a screen is left, what is written when it is drawn again, and when.

import { installRoutes, m$title, mount, ScrollView, Text, VStack } from '../index';
import { navigationBack, navigationPush, navigationRoot } from '../navigator';
import {
  holdListEnd,
  keepPlace,
  MOVED,
  resetScrollPlaces,
  scrollPlaces,
  yieldScroll,
} from '../scroll-restoration';
import { traversed } from './traversal';

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
/** The app has a press once the control's mark of it is painted (`choice.ts`): a frame, or the wait a page without frames gets. */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
const frames = async (count: number) => {
  for (let i = 0; i < count; i++) await frame();
};

/** How far a scroller can scroll, and the writes it took (jsdom has no `scrollTo` on elements). */
interface Limit {
  max: number;
}
const writes: { box: Element; place: ScrollToOptions }[] = [];

/** Makes `box` scroll like a browser's: `scrollTop` clamped to what the content allows, `scrollTo` applying a place and recording it. */
function scrolls(box: HTMLElement, limit: Limit): HTMLElement {
  let top = 0;
  Object.defineProperty(box, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (value: number) => {
      top = Math.max(0, Math.min(value, limit.max));
    },
  });
  Object.defineProperty(box, 'scrollLeft', { configurable: true, writable: true, value: 0 });
  box.scrollTo = ((place: ScrollToOptions) => {
    writes.push({ box, place });
    if (place.top !== undefined) box.scrollTop = place.top;
    if (place.left !== undefined) box.scrollLeft = place.left;
  }) as typeof box.scrollTo;
  return box;
}

/** The document scrolls: the root element is the scrolling element, limited like a box. */
function documentScrolls(limit: Limit): HTMLElement {
  Object.defineProperty(document, 'scrollingElement', {
    configurable: true,
    value: document.documentElement,
  });
  return scrolls(document.documentElement, limit);
}

/** A scroller in a screen: `overflow-y` is what makes a box one. */
function scroller(limit: Limit, className = 'bl-scroll') {
  const screen = document.createElement('div');
  const box = document.createElement('div');
  box.className = className;
  box.style.overflowY = 'auto';
  scrolls(box, limit);
  screen.appendChild(box);
  document.body.appendChild(screen);
  return { screen, box };
}

/**
 * A VirtualList's markup with the rows laid out by `heights` (what the browser would measure): a header over the rows, each row's rect from its place and the scroll. `edge` is the
 * scroller's top. Rows that are estimated and rows that are real are only different `heights`.
 */
function list(
  container: HTMLElement,
  heights: number[],
  { header = 300, edge = 0, scrolling = true } = {},
) {
  const box = document.createElement('div');
  box.className = 'bl-vlist';
  box.style.overflowY = scrolling ? 'auto' : 'visible';
  const head = document.createElement('div');
  head.className = 'bl-vlist-header';
  const body = document.createElement('div');
  body.className = 'bl-vlist-body';
  box.append(head, body);
  const state = { heights, header, edge };
  const scrolled = () => (scrolling ? box.scrollTop : document.documentElement.scrollTop);
  const top = (index: number) =>
    state.edge +
    state.header +
    state.heights.slice(0, index).reduce((a, b) => a + b, 0) -
    scrolled();
  const rows = state.heights.map((_, index) => {
    const row = document.createElement('div');
    row.className = 'bl-vlist-row';
    row.getBoundingClientRect = () =>
      ({
        top: top(index),
        bottom: top(index) + state.heights[index]!,
        height: state.heights[index]!,
        left: 0,
        right: 0,
        width: 0,
        x: 0,
        y: top(index),
      }) as DOMRect;
    body.appendChild(row);
    return row;
  });
  box.getBoundingClientRect = () =>
    ({
      top: state.edge,
      bottom: state.edge + 600,
      height: 600,
      left: 0,
      right: 0,
      width: 0,
      x: 0,
      y: state.edge,
    }) as DOMRect;
  box.getClientRects = () => [box.getBoundingClientRect()] as unknown as DOMRectList;
  container.appendChild(box);
  /** The height of everything: what a box (or the document) may scroll. */
  const total = () => state.header + state.heights.reduce((a, b) => a + b, 0) - 600;
  return { box, body, rows, state, total };
}

beforeEach(() => {
  resetScrollPlaces();
  writes.length = 0;
  // jsdom has no `scrollTo` on an element: a box that is drawn later takes the place it is given, unclamped (a test that limits its content gives it its own).
  Element.prototype.scrollTo = function (this: Element, place?: ScrollToOptions | number) {
    if (typeof place === 'object' && place.top !== undefined) this.scrollTop = place.top;
  } as typeof Element.prototype.scrollTo;
  documentScrolls({ max: 0 });
  installRoutes({ root: 'home', routes: { home: [], detail: [] }, tabs: [] } as never);
  document.body.replaceChildren();
  globalThis.history.replaceState(null, '', '/');
  globalThis.sessionStorage.clear();
});

describe('the place of a box that scrolls by itself', () => {
  it('is read once when the screen is left, and written once when it is drawn again, never smoothly', async () => {
    const limit = { max: 5000 };
    const { screen, box } = scroller(limit);
    const places = scrollPlaces('panel');
    box.scrollTop = 420;
    places.leave(screen, 'a');
    const next = scroller(limit);
    places.enter(next.screen, 'a');
    await frames(2);
    expect(next.box.scrollTop).toBe(420);
    expect(writes[writes.length - 1]?.place).toEqual({ top: 420, behavior: 'instant' });
  });

  it('is written once the content can hold it, however late it comes', async () => {
    const limit = { max: 0 };
    const { screen, box } = scroller(limit);
    scrollPlaces('late', { places: () => ({ k: [-1, 0, -1, 700] }) }).enter(screen, 'k');
    await frames(4);
    expect(box.scrollTop).toBe(0);
    // Rows arrive, and the box can scroll that far.
    limit.max = 1000;
    box.appendChild(document.createElement('div'));
    await frames(4);
    expect(box.scrollTop).toBe(700);
  });

  it('is written when the content grows without a change of the tree (an image that loads), the browser telling the size changed', async () => {
    const sizes: (() => void)[] = [];
    const observed: Element[] = [];
    const real = globalThis.ResizeObserver;
    globalThis.ResizeObserver = class {
      constructor(callback: () => void) {
        sizes.push(callback);
      }
      observe(target: Element) {
        observed.push(target);
      }
      disconnect() {}
      unobserve() {}
    } as unknown as typeof ResizeObserver;
    try {
      const limit = { max: 0 };
      const { screen, box } = scroller(limit);
      box.appendChild(document.createElement('div'));
      scrollPlaces('grow', { places: () => ({ k: [-1, 0, -1, 640] }) }).enter(screen, 'k');
      await frames(3);
      expect(box.scrollTop).toBe(0);
      expect(observed.some((target) => target.parentElement === box)).toBe(true);
      limit.max = 2000;
      sizes.forEach((callback) => callback());
      await frames(2);
      expect(box.scrollTop).toBe(640);
    } finally {
      globalThis.ResizeObserver = real;
    }
  });

  it('is given up when the person takes the scroll: what they did stays', async () => {
    const limit = { max: 0 };
    const { screen, box } = scroller(limit);
    scrollPlaces('taken', { places: () => ({ k: [-1, 0, -1, 700] }) }).enter(screen, 'k');
    await frames(3);
    screen.dispatchEvent(new Event('wheel'));
    limit.max = 1000;
    box.appendChild(document.createElement('div'));
    await frames(4);
    expect(box.scrollTop).toBe(0);
  });

  it('is written when the scroller itself arrives after the screen', async () => {
    const screen = document.createElement('div');
    document.body.appendChild(screen);
    scrollPlaces('empty', { places: () => ({ k: [-1, 0, -1, 300] }) }).enter(screen, 'k');
    await frames(3);
    const { box } = scroller({ max: 1000 });
    screen.appendChild(box);
    await frames(4);
    expect(box.scrollTop).toBe(300);
  });

  it('leaves out what is not a place of the screen: a carousel inside a row, a row of chips that scrolls across', () => {
    const limit = { max: 900 };
    const { screen, box } = scroller(limit);
    const row = document.createElement('div');
    row.className = 'bl-vlist-row';
    const carousel = scrolls(document.createElement('div'), { max: 300 });
    carousel.className = 'bl-scroll';
    carousel.style.overflowY = 'auto';
    row.appendChild(carousel);
    const chips = scrolls(document.createElement('div'), { max: 300 });
    chips.className = 'bl-scroll bl-scroll-area-horizontal';
    chips.style.overflowY = 'auto';
    screen.append(row, chips);
    carousel.scrollTop = 33;
    box.scrollTop = 250;
    const places = scrollPlaces('inner');
    places.leave(screen, 'k');
    // [document, the box]
    const saved = JSON.parse(globalThis.sessionStorage.getItem('bloom.scroll.inner') ?? 'null');
    expect(saved).toBeNull();
    places.persist(screen, 'k');
    expect(JSON.parse(globalThis.sessionStorage.getItem('bloom.scroll.inner')!).k).toEqual([
      -1, 0, -1, 250,
    ]);
  });
});

describe('the place of the document, in a single column', () => {
  it('is read when the screen is left and written when it is drawn again, over the browser that is told to leave it', async () => {
    const limit = { max: 4000 };
    const page = documentScrolls(limit);
    const { screen } = scroller({ max: 0 });
    // The scroller of the screen is the page's: its box does not scroll.
    screen.firstElementChild!.remove();
    const places = scrollPlaces();
    expect(history.scrollRestoration).toBe('manual');
    page.scrollTop = 1234;
    places.leave(screen, 'page-0');
    page.scrollTop = 0;
    places.enter(screen, 'page-0');
    await frames(2);
    expect(page.scrollTop).toBe(1234);
  });

  it('waits for the content to be tall enough (a feed that arrives after the screen), without polling', async () => {
    const limit = { max: 0 };
    const page = documentScrolls(limit);
    const { screen } = scroller({ max: 0 });
    scrollPlaces('doc-late', { places: () => ({ k: [-1, 2500] }) }).enter(screen, 'k');
    await frames(3);
    expect(page.scrollTop).toBe(0);
    limit.max = 9000;
    screen.appendChild(document.createElement('div'));
    await frames(3);
    expect(page.scrollTop).toBe(2500);
  });

  it('starts a screen with no place at the top: the document keeps the offset of the screen it replaced', async () => {
    const page = documentScrolls({ max: 4000 });
    const { screen } = scroller({ max: 0 });
    page.scrollTop = 800;
    scrollPlaces().enter(screen, 'page-7');
    await frames(2);
    expect(page.scrollTop).toBe(0);
  });

  it("is not written for a screen that went before its frame: the document is the screen in front's", async () => {
    const page = documentScrolls({ max: 4000 });
    const { screen } = scroller({ max: 0 });
    page.scrollTop = 800;
    scrollPlaces().enter(screen, 'page-8');
    screen.remove();
    await frames(2);
    expect(page.scrollTop).toBe(800);
    expect(writes).toEqual([]);
  });

  it('keeps a Deck wider than the window where it was across a reload, once the page is wide enough, and only that', async () => {
    const page = documentScrolls({ max: 0 });
    let room = 0;
    page.scrollTo = ((place: ScrollToOptions) => {
      writes.push({ box: page, place });
      page.scrollLeft = Math.min(place.left ?? 0, room);
    }) as typeof page.scrollTo;
    Object.defineProperty(globalThis.performance, 'getEntriesByType', {
      configurable: true,
      value: () => [{ type: 'reload' }],
    });
    globalThis.sessionStorage.setItem('bloom.scroll.left', '620');
    // The document is claimed once for the page: a copy of the module of its own for this case.
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('../scroll-restoration').scrollPlaces();
    });
    await frames(3);
    expect(page.scrollLeft).toBe(0);
    room = 3000;
    document.body.appendChild(document.createElement('div'));
    await frames(3);
    expect(page.scrollLeft).toBe(620);
    // what a page that goes keeps of it
    page.scrollLeft = 480;
    globalThis.dispatchEvent(new Event('pagehide'));
    expect(globalThis.sessionStorage.getItem('bloom.scroll.left')).toBe('480');
    delete (globalThis.performance as { getEntriesByType?: unknown }).getEntriesByType;
  });
});

describe('the place of a VirtualList', () => {
  it('brings the end above the composer when it is inside the window but below the list', async () => {
    const screen = document.createElement('div');
    screen.className = 'bl-bottom-toolbar-screen';
    document.body.appendChild(screen);
    const { box, total } = list(screen, [600, 40], { header: 0, edge: 48 });
    box.dataset.anchor = 'bottom';
    scrolls(box, { max: total() });
    Object.defineProperties(box, {
      clientHeight: { value: 600 },
      scrollHeight: { value: 640 },
    });
    const composer = document.createElement('div');
    composer.className = 'bl-bottom-composer';
    screen.append(composer);
    const end = document.createElement('div');
    end.className = 'bl-vlist-end';
    box.append(end);
    const edge = box.getBoundingClientRect().bottom;
    end.getBoundingClientRect = () => ({ bottom: edge + total() - box.scrollTop }) as DOMRect;
    const reveal = jest.fn(() => {
      box.scrollTop = total();
    });
    end.scrollIntoView = reveal;
    try {
      expect(end.getBoundingClientRect().bottom).toBeLessThan(window.innerHeight);
      expect(end.getBoundingClientRect().bottom).toBeGreaterThan(edge);
      holdListEnd(box);
      await frames(2);
      expect(end.getBoundingClientRect().bottom).toBe(edge);
      expect(reveal).toHaveBeenCalledWith({ block: 'end', inline: 'nearest', behavior: 'instant' });
      // A second layout with the marker already at the edge must leave the scroll alone.
      holdListEnd(box);
      await frames(2);
      expect(reveal).toHaveBeenCalledTimes(1);
    } finally {
      yieldScroll(box);
    }
  });

  /** What is read when the first screen was left, written into the list of the screen drawn again (rows only estimated). */
  function leftAt(real: number[], at: number, options?: Parameters<typeof list>[2]) {
    const screen = document.createElement('div');
    document.body.appendChild(screen);
    const first = list(screen, real, options);
    const scrolling = options?.scrolling !== false;
    const view = scrolling
      ? scrolls(first.box, { max: first.total() })
      : documentScrolls({ max: first.total() });
    view.scrollTop = at;
    return { screen, view, first };
  }

  it('is the first row in sight and how far its top is from the edge, not a pixel offset that estimated rows would land on another row', async () => {
    // Twenty rows of 250 px that the person saw; drawn again they are estimated at 64.
    const real = Array.from({ length: 20 }, () => 250);
    const { screen } = leftAt(real, 2130);
    const places = scrollPlaces('rows');
    places.persist(screen, 'k');
    // 300 header + 250 * 7 = 2050 is row 7's top; row 8's bottom (2300+...) is the first below 2130: row 7 spans 2050..2300 (below the edge 2130), so row 7 at -80.
    expect(JSON.parse(globalThis.sessionStorage.getItem('bloom.scroll.rows')!).k).toEqual([
      -1, 0, 7, -80,
    ]);

    const again = document.createElement('div');
    document.body.appendChild(again);
    const estimated = Array.from({ length: 20 }, () => 64);
    const second = list(again, estimated);
    const view = scrolls(second.box, { max: second.total() });
    places.enter(again, 'k');
    await frames(2);
    // row 7 is at 300 + 64 * 7 = 748 from the content's top, placed -80 from the edge
    expect(view.scrollTop).toBe(300 + 64 * 7 + 80);
    expect(second.rows[7]!.getBoundingClientRect().top).toBe(-80);
  });

  it('is waited for while the rows arrive, and kept on its row when the rows around it are laid out and move it', async () => {
    // The list is kept on its row until its layout has been still for a while (`SETTLE`), read on the clock: the test holds the clock
    // (the frames run), so a busy machine cannot make that while pass between two of its steps.
    jest.useFakeTimers({
      doNotFake: [
        'requestAnimationFrame',
        'cancelAnimationFrame',
        'performance',
        'Date',
        'queueMicrotask',
        'nextTick',
        'setImmediate',
      ],
    });
    try {
      const real = Array.from({ length: 30 }, () => 200);
      const { screen } = leftAt(real, 1950);
      const places = scrollPlaces('rows-late');
      places.persist(screen, 'k');
      expect(JSON.parse(globalThis.sessionStorage.getItem('bloom.scroll.rows-late')!).k).toEqual([
        -1, 0, 8, -50,
      ]);

      const again = document.createElement('div');
      document.body.appendChild(again);
      const second = list(
        again,
        Array.from({ length: 30 }, () => 64),
      );
      const view = scrolls(second.box, { max: second.total() });
      // only three rows have come: the row is not there, so nothing is written for it
      const arriving = second.rows.slice(3);
      arriving.forEach((row) => row.remove());
      places.enter(again, 'k');
      await frames(3);
      expect(view.scrollTop).toBe(0);
      expect(writes).toHaveLength(0);
      // the rest comes, estimated: the row is written at its offset
      arriving.forEach((row) => second.body.appendChild(row));
      await frames(3);
      expect(second.rows[8]!.getBoundingClientRect().top).toBe(-50);
      // the rows above it near the screen are laid out at their own height: the list moves, and is put on its row again
      for (const above of [5, 6, 7]) second.state.heights[above] = 200;
      second.body.appendChild(document.createElement('div'));
      await frames(3);
      expect(second.rows[8]!.getBoundingClientRect().top).toBe(-50);
      // and the person scrolling takes it over: nothing more is written
      const before = writes.length;
      again.dispatchEvent(new Event('wheel'));
      second.state.heights[4] = 500;
      second.body.appendChild(document.createElement('div'));
      await frames(3);
      expect(writes).toHaveLength(before);
    } finally {
      jest.useRealTimers();
    }
  });

  it("is the page's when the list flows with the document: the row is aligned in the viewport", async () => {
    const real = Array.from({ length: 20 }, () => 250);
    const screen = document.createElement('div');
    document.body.appendChild(screen);
    const first = list(screen, real, { scrolling: false });
    const page = documentScrolls({ max: first.total() });
    page.scrollTop = 1310;
    const places = scrollPlaces('flow');
    places.persist(screen, 'k');
    // row 4 spans 1300..1550 on the page: its top is -10 from the viewport's
    expect(JSON.parse(globalThis.sessionStorage.getItem('bloom.scroll.flow')!).k).toEqual([4, -10]);

    page.scrollTop = 0;
    const again = document.createElement('div');
    document.body.appendChild(again);
    const second = list(
      again,
      Array.from({ length: 20 }, () => 64),
      { scrolling: false },
    );
    Object.assign(page, {});
    places.enter(again, 'k');
    await frames(2);
    expect(second.rows[4]!.getBoundingClientRect().top).toBe(-10);
  });

  it('is the top for a list that was not scrolled, and the pinned row (a tab strip held in sight) is no place', async () => {
    const real = Array.from({ length: 6 }, () => 200);
    const { screen, view, first } = leftAt(real, 0);
    const places = scrollPlaces('pin');
    places.persist(screen, 'top');
    expect(JSON.parse(globalThis.sessionStorage.getItem('bloom.scroll.pin')!).top).toEqual([
      -1, 0, -1, 0,
    ]);
    // scrolled with row 0 pinned over the others: the anchor is the first row that is not the pinned one
    first.rows[0]!.setAttribute('data-pinned', '');
    first.rows[0]!.getBoundingClientRect = () => ({ top: 0, bottom: 50, height: 50 }) as DOMRect;
    view.scrollTop = 460;
    places.persist(screen, 'pinned');
    expect(JSON.parse(globalThis.sessionStorage.getItem('bloom.scroll.pin')!).pinned).toEqual([
      -1, 0, 1, 40,
    ]);
  });
});

describe('the places of a history', () => {
  it('belong to the entry and the panel: two panels with the same entry keys do not mix', async () => {
    const limit = { max: 5000 };
    const one = scroller(limit);
    const two = scroller(limit);
    one.box.scrollTop = 100;
    two.box.scrollTop = 900;
    scrollPlaces('left').leave(one.screen, 'entry-1');
    scrollPlaces('right').leave(two.screen, 'entry-1');
    const fresh = scroller(limit);
    scrollPlaces('left').enter(fresh.screen, 'entry-1');
    await frames(2);
    expect(fresh.box.scrollTop).toBe(100);
    const other = scroller(limit);
    scrollPlaces('right').enter(other.screen, 'entry-1');
    await frames(2);
    expect(other.box.scrollTop).toBe(900);
  });

  it("are the host's when it keeps them, and it is told each place and each drop", () => {
    const limit = { max: 5000 };
    const { screen, box } = scroller(limit);
    let held: Record<string, readonly number[]> = { old: [-1, 0, -1, 5], gone: [-1, 0, -1, 9] };
    const changed = jest.fn((places: Record<string, readonly number[]>) => {
      held = places;
    });
    const places = scrollPlaces('hosted', { places: () => held, changed });
    box.scrollTop = 77;
    places.leave(screen, 'now');
    expect(changed).toHaveBeenLastCalledWith({
      old: [-1, 0, -1, 5],
      gone: [-1, 0, -1, 9],
      now: [-1, 0, -1, 77],
    });
    places.keep(['old', 'now']);
    expect(changed).toHaveBeenLastCalledWith({ old: [-1, 0, -1, 5], now: [-1, 0, -1, 77] });
    changed.mockClear();
    places.keep(['old', 'now']);
    expect(changed).not.toHaveBeenCalled();
  });

  it('are dropped with the entries the history dropped, and the memory holds a bounded number of panels', () => {
    const { screen } = scroller({ max: 100 });
    const places = scrollPlaces('drops');
    places.leave(screen, 'a');
    places.leave(screen, 'b');
    places.keep(['b']);
    places.persist(screen, undefined);
    expect(
      Object.keys(JSON.parse(globalThis.sessionStorage.getItem('bloom.scroll.drops')!)),
    ).toEqual(['b']);
    for (let i = 0; i < 40; i++) scrollPlaces(`panel-${i}`).leave(screen, 'k');
    // the oldest panels' places are gone from memory: a panel made again for the first reads its storage, which holds nothing
    globalThis.sessionStorage.clear();
    scrollPlaces('drops').persist(screen, undefined);
    expect(JSON.parse(globalThis.sessionStorage.getItem('bloom.scroll.drops')!)).toEqual({});
  });

  it('are kept in the history entry when the page is hidden, and read back from it (a reload)', async () => {
    const limit = { max: 5000 };
    const page = documentScrolls(limit);
    const { screen } = scroller({ max: 0 });
    screen.firstElementChild!.remove();
    page.scrollTop = 612;
    scrollPlaces().persist(screen, 'page-0');
    expect(
      (history.state as { bloomScroll: Record<string, number[]> }).bloomScroll['page-0'],
    ).toEqual([-1, 612]);
    // a later session of the same entry holds it
    resetScrollPlaces();
    page.scrollTop = 0;
    scrollPlaces().enter(screen, 'page-0');
    await frames(2);
    expect(page.scrollTop).toBe(612);
  });
});

describe('Back and Forward of a stack', () => {
  const style = document.createElement('style');
  beforeEach(() => {
    style.textContent = '.bl-scroll { overflow-y: auto; }';
    document.head.appendChild(style);
  });
  afterEach(() => style.remove());

  const stack = () =>
    mount(
      (() =>
        navigationRoot([], [], undefined, (route: string) =>
          m$title(
            ScrollView(VStack(Text(route === 'detail' ? 'detail' : 'home'))),
            route === 'detail' ? 'Detail' : 'Home',
          ),
        )) as never,
      document.body,
    );
  // The screen in sight's: the one the stack keeps under it is out of sight (`hidden`).
  const box = () =>
    document.querySelector('.bl-navigation-screen:not([hidden]) .bl-scroll') as HTMLElement;

  it('write the screen back where it was left, in its own scroller, and the screen pushed starts at the top', async () => {
    const limit = { max: 5000 };
    const dispose = stack();
    await settle();
    scrolls(box(), limit).scrollTop = 260;
    navigationPush('detail');
    await settle();
    expect(box().textContent).toBe('detail');
    await frames(2);
    expect(box().scrollTop).toBe(0);
    // Back through the app: the home screen is drawn again, and put where it was left
    navigationBack();
    await traversed();
    expect(box().textContent).toBe('home');
    await frames(6);
    expect(box().scrollTop).toBe(260);
    dispose();
  });

  it("write it back for the browser's own Back and Forward buttons (popstate), and Forward again", async () => {
    const limit = { max: 5000 };
    const dispose = stack();
    await settle();
    scrolls(box(), limit).scrollTop = 310;
    navigationPush('detail');
    await settle();
    scrolls(box(), limit).scrollTop = 45;
    // the browser's button
    globalThis.history.back();
    await traversed();
    expect(box().textContent).toBe('home');
    await frames(6);
    expect(box().scrollTop).toBe(310);
    globalThis.history.forward();
    await traversed();
    expect(box().textContent).toBe('detail');
    await frames(6);
    expect(box().scrollTop).toBe(45);
    dispose();
  });

  it('write the document back in a single column, where the screens are not scrollers', async () => {
    const page = documentScrolls({ max: 6000 });
    style.textContent = '';
    const dispose = stack();
    await settle();
    page.scrollTop = 1500;
    navigationPush('detail');
    await settle();
    await frames(3);
    expect(page.scrollTop).toBe(0);
    page.scrollTop = 80;
    navigationBack();
    await traversed();
    await frames(6);
    expect(page.scrollTop).toBe(1500);
    dispose();
  });

  it("put a tab bar's page chosen again where it was left, though it is drawn for a new entry", async () => {
    installRoutes({
      root: 'home',
      routes: { home: [], detail: [] },
      tabs: [
        { case: 'home', title: 'Home', icon: 'home' },
        { case: 'detail', title: 'Detail', icon: 'detail' },
      ],
    } as never);
    const limit = { max: 5000 };
    const dispose = mount(
      (() =>
        navigationRoot(
          [
            { route: 'home', title: 'Home', icon: 'home' },
            { route: 'detail', title: 'Detail', icon: 'detail' },
          ] as never,
          [],
          undefined,
          (route: string) => ScrollView(VStack(Text(route))),
        )) as never,
      document.body,
    );
    const tab = (n: number) => document.querySelectorAll<HTMLElement>('.bl-bottom-tab')[n]!;
    await settle();
    const home = box();
    scrolls(home, limit).scrollTop = 420;
    tab(1).click();
    await painted();
    expect(box().textContent).toBe('detail');
    // Covered, the box loses its offset as a browser's does.
    home.scrollTop = 0;
    tab(0).click();
    await painted();
    expect(box()).toBe(home);
    await frames(2);
    expect(home.scrollTop).toBe(420);
    dispose();
  });

  it('drop the places of what a push dropped from ahead', async () => {
    const limit = { max: 5000 };
    const dispose = stack();
    await settle();
    scrolls(box(), limit);
    navigationPush('detail');
    await settle();
    scrolls(box(), limit).scrollTop = 99;
    navigationBack();
    await traversed();
    // a new push replaces what was ahead (the detail entry): its place goes with it
    navigationPush('detail');
    await settle();
    globalThis.dispatchEvent(new Event('pagehide'));
    const kept = (history.state as { bloomScroll: Record<string, number[]> }).bloomScroll;
    // the home entry (page-1) and the detail pushed now (page-3); the detail that was ahead (page-2) is gone
    expect(Object.keys(kept).sort()).toEqual(['page-1', 'page-3']);
    dispose();
  });
});

describe('a stack the shell moves to another layout', () => {
  // jsdom lays nothing out: the scroller is one the moment it is drawn, and a scrollTop is a number the test sets (a box out of the page loses it: the test resets it).
  it('keeps where its screens were scrolled to, and says it was moved', async () => {
    const style = document.createElement('style');
    style.textContent = '.bl-scroll { overflow-y: auto; }';
    document.head.appendChild(style);
    const first = document.createElement('div');
    const second = document.createElement('div');
    document.body.append(first, second);
    const dispose = mount(
      (() =>
        navigationRoot([], [], undefined, () =>
          m$title(ScrollView(VStack(Text('home'))), 'Home'),
        )) as never,
      first,
    );
    await settle();
    const host = first.querySelector('.bl-navigation-stack') as HTMLElement;
    expect(host.localName).toBe('bl-stack');
    const moved = jest.fn();
    host.addEventListener(MOVED, moved);
    const box = scrolls(host.querySelector('.bl-scroll') as HTMLElement, { max: 5000 });
    box.scrollTop = 340;
    box.dispatchEvent(new Event('scroll'));
    // The layout changes: the host goes where the other layout draws it, and its box has lost its place.
    second.appendChild(host);
    box.scrollTop = 0;
    expect(moved).toHaveBeenCalledTimes(1);
    await frame();
    await frame();
    expect(box.scrollTop).toBe(340);
    style.remove();
    dispose();
  });

  it('moves the reading place once to the final host before the next frame, even with a deferred placeholder', async () => {
    const page = documentScrolls({ max: 3000 });
    const stack = document.createElement('div');
    document.body.append(stack);
    const release = keepPlace(stack);
    try {
      page.scrollTop = 740;
      document.dispatchEvent(new Event('scroll'));
      const placeholder = scroller({ max: 0 }).box;
      placeholder.append(stack);
      stack.dispatchEvent(new Event(MOVED));
      const card = scroller({ max: 3000 }).box;
      card.append(stack);
      stack.dispatchEvent(new Event(MOVED));
      await Promise.resolve();
      expect(card.scrollTop).toBe(740);
      expect(writes.filter((write) => write.box === placeholder)).toHaveLength(0);
      // A user scroll in the new pane is never overwritten by a retry of the discarded move.
      card.scrollTop = 860;
      card.dispatchEvent(new Event('scroll'));
      await frame();
      expect(card.scrollTop).toBe(860);
    } finally {
      release();
    }
  });

  it('says nothing when it is drawn for the first time', async () => {
    const dispose = mount(
      (() => navigationRoot([], [], undefined, () => VStack(Text('home')))) as never,
      document.body,
    );
    await settle();
    const host = document.querySelector('.bl-navigation-stack') as HTMLElement;
    const moved = jest.fn();
    host.addEventListener(MOVED, moved);
    expect(moved).not.toHaveBeenCalled();
    dispose();
  });
});
