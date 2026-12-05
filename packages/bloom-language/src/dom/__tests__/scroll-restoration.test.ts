/** @jest-environment jsdom */
// `.restorationKey(…)` on the DOM (`scroll-restoration.ts`): where a keyed scroller is written, read and given back. jsdom has no
// layout, so a scroller here is a stub with the sizes a test gives it and a `ResizeObserver` the test fires; the real offsets
// (a `ScrollArea`, a `VirtualList`, the deck, through Back, Forward and a reload) are Chromium's, in
// `crates/bloomc/scripts/scroll-restoration-chrome.mjs`.
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

// A module of its own, so its names are not the page's globals (`scroll`).
export {};

type Module = typeof import('../scroll-restoration');
type Reactive = typeof import('../reactive');

/** A scroller with the layout a test gives it. */
function scroller(layout: { clientHeight?: number; scrollHeight?: number; top?: number } = {}) {
  const element = document.createElement('div');
  document.body.appendChild(element);
  let top = layout.top ?? 0;
  const state = {
    clientHeight: layout.clientHeight ?? 700,
    scrollHeight: layout.scrollHeight ?? 5000,
  };
  Object.defineProperty(element, 'clientHeight', { get: () => state.clientHeight });
  Object.defineProperty(element, 'scrollTop', {
    get: () => top,
    set: (v: number) => {
      top = Math.max(0, Math.min(v, state.scrollHeight - state.clientHeight));
    },
  });
  element.scrollTo = ((options: ScrollToOptions) => {
    element.scrollTop = options.top ?? 0;
  }) as typeof element.scrollTo;
  return { element, state };
}

/** The observers made, so a test can report a size change. */
const observers: { callback: () => void; disconnected: boolean }[] = [];

let scroll: Module;
let reactive: Reactive;

beforeEach(() => {
  jest.useFakeTimers();
  history.replaceState(null, '');
  sessionStorage.clear();
  document.body.replaceChildren();
  observers.length = 0;
  (globalThis as { ResizeObserver?: unknown }).ResizeObserver = class {
    private record = { callback: () => {}, disconnected: false };
    constructor(callback: () => void) {
      this.record.callback = callback;
      observers.push(this.record);
    }
    observe() {}
    disconnect() {
      this.record.disconnected = true;
    }
  };
  jest.isolateModules(() => {
    scroll = require('../scroll-restoration');
    reactive = require('../reactive');
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

/** Draws a keyed scroller under the entry the page is on, as a view's body does. */
function draw(key: string, layout?: Parameters<typeof scroller>[0]) {
  const s = scroller(layout);
  const dispose = reactive.root((stop) => {
    scroll.restoreScroll(s.element, key);
    return stop;
  });
  return { ...s, dispose };
}

const report = () => {
  for (const observer of [...observers]) if (!observer.disconnected) observer.callback();
};

describe('the entry', () => {
  it('gets an id, kept in the history state beside what the state already held', () => {
    history.replaceState({ bloomStack: [{ kind: 'home' }] }, '');
    scroll.enterScrollEntry();
    expect(history.state.bloomStack).toEqual([{ kind: 'home' }]);
    expect(typeof history.state.bloomEntry).toBe('string');
    const id = history.state.bloomEntry;
    scroll.enterScrollEntry();
    expect(history.state.bloomEntry).toBe(id);
  });
});

describe('leaving', () => {
  it("writes the offsets of the scrollers into the entry's history state and sessionStorage, once", () => {
    const feed = draw('feed');
    const rows = draw('rows');
    feed.element.scrollTop = 300;
    rows.element.scrollTop = 900;
    const writes = jest.spyOn(history, 'replaceState');
    scroll.leaveScroll();
    expect(history.state.bloomScroll).toEqual({ feed: 300, rows: 900 });
    expect(sessionStorage.getItem(`bloom-scroll:${history.state.bloomEntry}`)).toBe(
      '{"feed":300,"rows":900}',
    );
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it('reads nothing as the scroller scrolls: only leaving reads it', () => {
    const feed = draw('feed');
    const writes = jest.spyOn(history, 'replaceState');
    for (const top of [10, 20, 30, 40]) feed.element.scrollTop = top;
    feed.element.dispatchEvent(new Event('scroll'));
    expect(writes).not.toHaveBeenCalled();
    expect(history.state?.bloomScroll).toBeUndefined();
  });

  it('does not take a scroller that is hidden or out of the document for being at 0', () => {
    const feed = draw('feed');
    feed.element.scrollTop = 300;
    scroll.leaveScroll();
    feed.state.clientHeight = 0;
    feed.element.scrollTop = 0;
    scroll.leaveScroll();
    expect(history.state.bloomScroll).toEqual({ feed: 300 });
    feed.state.clientHeight = 700;
    feed.element.remove();
    scroll.leaveScroll();
    expect(history.state.bloomScroll).toEqual({ feed: 300 });
  });

  it('forgets a scroller that is gone', () => {
    const feed = draw('feed');
    feed.element.scrollTop = 300;
    feed.dispose();
    feed.element.scrollTop = 500;
    scroll.leaveScroll();
    expect(history.state?.bloomScroll).toBeUndefined();
  });
});

describe('coming back', () => {
  /** Leaves an entry with a feed at 300, and comes back to a page that has not drawn anything. */
  function leaveAndReturn(): void {
    const feed = draw('feed');
    feed.element.scrollTop = 300;
    scroll.leaveScroll();
    feed.dispose();
  }

  it('goes to the saved offset once the scroller is tall enough, and is told by the browser when it is', () => {
    leaveAndReturn();
    const again = draw('feed', { scrollHeight: 400 });
    // Not tall enough: the offset it can reach is the most there is.
    report();
    expect(again.element.scrollTop).toBe(0);
    again.state.scrollHeight = 5000;
    report();
    expect(again.element.scrollTop).toBe(300);
    // Landed: the observer is let go.
    expect(observers.every((o) => o.disconnected)).toBe(true);
  });

  it('goes at once when the content is already there', () => {
    leaveAndReturn();
    const again = draw('feed');
    report();
    expect(again.element.scrollTop).toBe(300);
  });

  it('gives up after two seconds, wherever it is', () => {
    leaveAndReturn();
    const again = draw('feed', { scrollHeight: 400 });
    jest.advanceTimersByTime(2000);
    expect(observers.every((o) => o.disconnected)).toBe(true);
    again.state.scrollHeight = 5000;
    report();
    expect(again.element.scrollTop).toBe(0);
  });

  it('leaves the scroller to the person the moment they touch it', () => {
    leaveAndReturn();
    const again = draw('feed', { scrollHeight: 400 });
    again.element.dispatchEvent(new Event('wheel'));
    expect(observers.every((o) => o.disconnected)).toBe(true);
    again.state.scrollHeight = 5000;
    report();
    expect(again.element.scrollTop).toBe(0);
  });

  it('keeps what was saved while it has not landed, and writes the new place once it has', () => {
    leaveAndReturn();
    const again = draw('feed', { scrollHeight: 400 });
    // The person leaves again before the content was there: the saved 300 is not overwritten by 0.
    scroll.leaveScroll();
    expect(history.state.bloomScroll).toEqual({ feed: 300 });
    again.state.scrollHeight = 5000;
    report();
    again.element.scrollTop = 450;
    scroll.leaveScroll();
    expect(history.state.bloomScroll).toEqual({ feed: 450 });
  });

  it('has nothing to restore under an entry that saved nothing, or an offset of 0', () => {
    const fresh = draw('feed');
    report();
    expect(fresh.element.scrollTop).toBe(0);
    expect(observers).toHaveLength(0);
  });

  it("reads another key's offset only for that key", () => {
    leaveAndReturn();
    const other = draw('other');
    report();
    expect(other.element.scrollTop).toBe(0);
  });
});

describe('a reload', () => {
  it('reads what the page kept in sessionStorage when it went, newer than the state', () => {
    const feed = draw('feed');
    feed.element.scrollTop = 300;
    scroll.leaveScroll();
    // The page scrolled on and went (`pagehide` writes sessionStorage alone: the state cannot be written as a page unloads).
    feed.element.scrollTop = 420;
    dispatchEvent(new Event('pagehide'));
    expect(history.state.bloomScroll).toEqual({ feed: 300 });

    // A new document: nothing in memory, the same history entry.
    let reloaded!: Module;
    let reactiveAgain!: Reactive;
    jest.isolateModules(() => {
      reloaded = require('../scroll-restoration');
      reactiveAgain = require('../reactive');
    });
    const s = scroller();
    reactiveAgain.root(() => reloaded.restoreScroll(s.element, 'feed'));
    report();
    expect(s.element.scrollTop).toBe(420);
  });

  it('falls back to the history state when sessionStorage is not there', () => {
    const feed = draw('feed');
    feed.element.scrollTop = 300;
    scroll.leaveScroll();
    sessionStorage.clear();
    jest.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    let reloaded!: Module;
    let reactiveAgain!: Reactive;
    jest.isolateModules(() => {
      reloaded = require('../scroll-restoration');
      reactiveAgain = require('../reactive');
    });
    const s = scroller();
    reactiveAgain.root(() => reloaded.restoreScroll(s.element, 'feed'));
    report();
    expect(s.element.scrollTop).toBe(300);
  });
});

describe('Back and Forward', () => {
  it('saves the screen it leaves from memory, and the screen it comes to reads its own entry', () => {
    history.replaceState({ n: 1 }, '');
    scroll.enterScrollEntry();
    const first = history.state.bloomEntry;
    const feed = draw('feed');
    feed.element.scrollTop = 300;
    // A push: the departing entry's state is written, the new entry has its own id.
    scroll.leaveScroll();
    const firstState = JSON.parse(JSON.stringify(history.state));
    history.pushState({ n: 2 }, '');
    scroll.enterScrollEntry();
    expect(history.state.bloomEntry).not.toBe(first);
    feed.dispose();
    const profile = draw('profile');
    profile.element.scrollTop = 80;
    // Back: the browser puts the first entry's state in place, then the page saves the screen it leaves (from memory: the
    // state of the entry it leaves can no longer be written) and takes the entry it comes to.
    history.replaceState(firstState, '');
    scroll.saveScroll();
    scroll.enterScrollEntry();
    profile.dispose();
    expect(history.state.bloomEntry).toBe(first);
    const back = draw('feed');
    report();
    expect(back.element.scrollTop).toBe(300);
  });
});
