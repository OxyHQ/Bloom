/** @jest-environment jsdom */
// A navigator for each panel (`docs/panel-navigation.mdx`): two panels of a window navigate apart, each with its own history, Back, Forward and scroll places; the address
// bar is the active panel's alone; a history is plain data a host saves and restores.

import { HStack, installRoutes, m$title, mount, ScrollView, Text, VStack } from '../index';
import {
  navigationBack,
  navigationCanGoBack,
  navigationCanGoForward,
  navigationGo,
  navigationForward,
  navigationHistorySnapshot,
  navigationLink,
  navigationOpenPanel,
  navigationPanel,
  navigationPush,
  navigationReplace,
  navigationRoot,
  type PanelOptions,
} from '../navigator';
import type { NavigationState } from '../navigation-history';
import { $signal } from '../reactive';
import { resetScrollPlaces } from '../scroll-restoration';

/** The text of what is in sight: a screen the stack keeps covered, or a tab kept out of sight (`hidden`), is not. */
const inSight = (node: Element | null | undefined): string => {
  if (!node) return '';
  const copy = node.cloneNode(true) as Element;
  for (const covered of copy.querySelectorAll('[hidden]')) covered.remove();
  return copy.textContent ?? '';
};

const table = {
  root: 'home',
  routes: {
    home: [],
    c: [{ label: 'id', type: 'String' }],
    page: [{ label: 'n', type: 'Int' }],
  },
  tabs: [],
};
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const later = () => new Promise((resolve) => setTimeout(resolve, 25));
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));

const screen = (route: { kind: string; [label: string]: unknown }) =>
  m$title(
    ScrollView(
      VStack(
        Text(`${route.kind}:${String(route.id ?? route.n ?? '')}|`),
        navigationLink({ kind: 'c', id: 'link' }, Text('Open')),
        navigationLink({ kind: 'c', id: 'side' }, Text('Open beside'), true),
      ),
    ),
    route.kind,
  );

/** `NavigationPanel(...)` as the compiled call passes it: positional values. */
const panel = (o: PanelOptions, content: () => never) =>
  navigationPanel(
    o.id,
    o.active,
    o.source,
    o.state,
    o.onChange,
    o.openPanel,
    o.scroll,
    o.onScroll,
    content,
  );

const stacks = () => [...document.querySelectorAll<HTMLElement>('.bl-navigation-stack')];
const text = (panel: number) => inSight(stacks()[panel]!.querySelector('.bl-navigation-screens'));
const front = (panel: number) => /^([^|]*)\|/.exec(text(panel))?.[1];
/** The person presses inside a panel: the navigator a bare `push(…)` of a handler reaches is that panel's. */
const touch = (panel: number) =>
  stacks()[panel]!.dispatchEvent(new Event('pointerdown', { bubbles: true }));

/** Two panels in a row, the first active unless said; each one's options as the host passes them. */
function window2(a: Partial<PanelOptions> = {}, b: Partial<PanelOptions> = {}) {
  const [aActive, setA] = $signal(true);
  const [bActive, setB] = $signal(false);
  const dispose = mount(
    () =>
      HStack(
        panel({ id: 'a', active: () => aActive(), ...a }, () =>
          navigationRoot([], [], undefined, screen),
        ),
        panel({ id: 'b', active: () => bActive(), ...b }, () =>
          navigationRoot([], [], undefined, screen),
        ),
      ),
    document.body,
  );
  return {
    dispose,
    activate(panel: 'a' | 'b') {
      setA(panel === 'a');
      setB(panel === 'b');
    },
  };
}

// jsdom has no `scrollTo` on an element: a box takes the place it is given, as the DOM's restoration writes it (`scroll-restoration.ts`).
Element.prototype.scrollTo = function (this: Element, place?: ScrollToOptions | number) {
  if (typeof place === 'object' && place.top !== undefined) this.scrollTop = place.top;
} as typeof Element.prototype.scrollTo;

beforeEach(() => {
  resetScrollPlaces();
  installRoutes(table, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  sessionStorage.clear();
});

describe('two panels navigate apart', () => {
  it('each has its own stack: a push in one leaves the other where it was', async () => {
    const w = window2();
    try {
      await settle();
      expect([front(0), front(1)]).toEqual(['home:', 'home:']);
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      expect([front(0), front(1)]).toEqual(['c:1', 'home:']);
      touch(1);
      navigationPush({ kind: 'page', n: 7 });
      navigationPush({ kind: 'c', id: '2' });
      await settle();
      expect([front(0), front(1)]).toEqual(['c:1', 'c:2']);
      touch(0);
      expect(navigationCanGoBack()).toBe(true);
      touch(1);
      expect(navigationHistorySnapshot().entries.map((e) => e.path)).toEqual([
        '/',
        '/page/7',
        '/c/2',
      ]);
    } finally {
      w.dispose();
    }
  });

  it('goes back and forward in the panel it belongs to, and go(-2) takes it to the start', async () => {
    const w = window2();
    try {
      await settle();
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      navigationPush({ kind: 'c', id: '2' });
      navigationPush({ kind: 'c', id: '3' });
      touch(1);
      navigationPush({ kind: 'c', id: 'x' });
      await settle();
      touch(0);
      navigationBack();
      await settle();
      expect([front(0), front(1)]).toEqual(['c:2', 'c:x']);
      expect(navigationCanGoForward()).toBe(true);
      navigationForward();
      await settle();
      expect(front(0)).toBe('c:3');
      expect(navigationCanGoForward()).toBe(false);
      navigationGo(-2);
      await settle();
      expect([front(0), front(1)]).toEqual(['c:1', 'c:x']);
      navigationGo(-9);
      await settle();
      expect(front(0)).toBe('home:');
      expect(navigationCanGoBack()).toBe(false);
      // What was ahead of the place is thrown away by a push.
      navigationGo(2);
      navigationBack();
      navigationPush({ kind: 'page', n: 5 });
      await settle();
      expect(navigationHistorySnapshot().entries.map((e) => e.path)).toEqual([
        '/',
        '/c/1',
        '/page/5',
      ]);
      expect(navigationCanGoForward()).toBe(false);
    } finally {
      w.dispose();
    }
  });

  it('replaces the screen in front of the panel, not of the others', async () => {
    const w = window2();
    try {
      await settle();
      touch(1);
      navigationReplace({ kind: 'c', id: 'r' });
      await settle();
      expect([front(0), front(1)]).toEqual(['home:', 'c:r']);
      expect(navigationHistorySnapshot().entries).toHaveLength(1);
    } finally {
      w.dispose();
    }
  });

  it('draws Back on a pushed screen, and it goes back in its own panel', async () => {
    const w = window2();
    try {
      await settle();
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      touch(1);
      navigationPush({ kind: 'c', id: '2' });
      await settle();
      const backs = stacks().map((s) =>
        s.querySelector<HTMLElement>('.bl-navigation-screen:not([hidden]) .bl-top-toolbar-back'),
      );
      expect(backs.every(Boolean)).toBe(true);
      backs[1]!.click();
      await settle();
      expect([front(0), front(1)]).toEqual(['c:1', 'home:']);
    } finally {
      w.dispose();
    }
  });
});

describe('a link goes where it is drawn', () => {
  it('pushes in the panel that holds it, whichever panel the person last touched', async () => {
    const w = window2();
    try {
      await settle();
      touch(0);
      stacks()[1]!.querySelector<HTMLElement>('a.bl-nav-link')!.click();
      await settle();
      expect([front(0), front(1)]).toEqual(['home:', 'c:link']);
    } finally {
      w.dispose();
    }
  });

  it('opens in a new panel when the link asks, or on a ⌘ or Ctrl click, and navigates here otherwise', async () => {
    const opened: string[] = [];
    const w = window2({ openPanel: (path) => opened.push(path) });
    try {
      await settle();
      const [plain, beside] = [...stacks()[0]!.querySelectorAll<HTMLElement>('a.bl-nav-link')];
      beside!.click();
      expect(opened).toEqual(['/c/side']);
      expect(front(0)).toBe('home:');
      plain!.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, metaKey: true }),
      );
      plain!.dispatchEvent(
        new MouseEvent('click', { bubbles: true, cancelable: true, ctrlKey: true }),
      );
      expect(opened).toEqual(['/c/side', '/c/link', '/c/link']);
      expect(front(0)).toBe('home:');
      // A Shift click is the browser's; a plain click is the panel's own push.
      const shift = new MouseEvent('click', { bubbles: true, cancelable: true, shiftKey: true });
      plain!.dispatchEvent(shift);
      expect(shift.defaultPrevented).toBe(false);
      plain!.click();
      await settle();
      expect(front(0)).toBe('c:link');
      expect(opened).toHaveLength(3);
    } finally {
      w.dispose();
    }
  });

  it('opens a route in a new panel from a handler, and says false when the host has no way to', async () => {
    const opened: string[] = [];
    const w = window2({ openPanel: (path) => opened.push(path) });
    try {
      await settle();
      touch(0);
      expect(navigationOpenPanel({ kind: 'page', n: 3 })).toBe(true);
      touch(1);
      expect(navigationOpenPanel({ kind: 'page', n: 4 })).toBe(false);
      expect(opened).toEqual(['/page/3']);
    } finally {
      w.dispose();
    }
  });

  it('marks the link to the screen in front as the current page', async () => {
    const w = window2();
    try {
      await settle();
      touch(0);
      navigationPush({ kind: 'c', id: 'link' });
      await settle();
      const current = (panel: number) =>
        [
          ...stacks()[panel]!.querySelectorAll('.bl-navigation-screen:not([hidden]) a.bl-nav-link'),
        ].map((a) => a.getAttribute('aria-current'));
      expect(current(0)).toEqual(['page', null]);
      expect(current(1)).toEqual([null, null]);
    } finally {
      w.dispose();
    }
  });
});

describe('a history is data', () => {
  it('reports every change as entries with unique keys and the place in front', async () => {
    const seen: { entries: readonly { key: string; path: string }[]; index: number }[] = [];
    const w = window2({ onChange: (state) => seen.push(state) });
    try {
      await settle();
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      navigationPush({ kind: 'page', n: 2 });
      navigationBack();
      await settle();
      const last = seen[seen.length - 1]!;
      expect(last.entries.map((e) => e.path)).toEqual(['/', '/c/1', '/page/2']);
      expect(last.index).toBe(1);
      expect(new Set(last.entries.map((e) => e.key)).size).toBe(3);
      expect(last.entries.every((e) => e.key.startsWith('a-'))).toBe(true);
      // Plain data: nothing but the key and the path.
      expect(JSON.parse(JSON.stringify(last))).toEqual(last);
      expect(Object.keys(last.entries[0]!).sort()).toEqual(['key', 'path']);
    } finally {
      w.dispose();
    }
  });

  it('draws a saved history again: the same screens, the same place, Back and Forward working', async () => {
    const saved = {
      entries: [
        { key: 'k1', path: '/' },
        { key: 'k2', path: '/c/saved' },
        { key: 'k3', path: '/page/9' },
      ],
      index: 1,
    };
    const [held, setHeld] = $signal<NavigationState>(saved);
    const w = window2({ state: () => held(), onChange: (state) => setHeld(state) });
    try {
      await settle();
      expect(front(0)).toBe('c:saved');
      expect(front(1)).toBe('home:');
      touch(0);
      expect(navigationCanGoBack()).toBe(true);
      expect(navigationCanGoForward()).toBe(true);
      navigationForward();
      await settle();
      expect(front(0)).toBe('page:9');
      // A push throws away what was ahead of the place, and the host stores what it is given.
      navigationBack();
      navigationPush({ kind: 'c', id: 'after' });
      await settle();
      expect(front(0)).toBe('c:after');
      expect(held().entries.map((e) => e.path)).toEqual(['/', '/c/saved', '/c/after']);
    } finally {
      w.dispose();
    }
  });

  it('is controlled when the host hands it back: a change is asked for, and the host decides', async () => {
    const [held, setHeld] = $signal({ entries: [{ key: 'r', path: '/' }], index: 0 });
    const asked: number[] = [];
    const w = window2({
      state: () => held(),
      onChange: (state) => {
        asked.push(state.entries.length);
        setHeld(state);
      },
    });
    try {
      await settle();
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      expect(front(0)).toBe('c:1');
      expect(asked).toEqual([2]);
      // The host rewinds it: the panel draws what the host says.
      setHeld({ entries: [{ key: 'r', path: '/' }], index: 0 });
      await settle();
      expect(front(0)).toBe('home:');
    } finally {
      w.dispose();
    }
  });

  it("starts from the panel's source, else from the root", async () => {
    const w = window2({ source: '/page/4' });
    try {
      await settle();
      expect([front(0), front(1)]).toEqual(['page:4', 'home:']);
    } finally {
      w.dispose();
    }
  });

  it('refuses a history whose keys repeat or are empty', () => {
    expect(() => {
      const w = window2({
        state: () => ({
          entries: [
            { key: 'x', path: '/' },
            { key: 'x', path: '/c/1' },
          ],
          index: 0,
        }),
      });
      w.dispose();
    }).toThrow(/unique/);
  });
});

describe("the address bar is the active panel's", () => {
  it("shows the active panel's screen: a push in it writes the URL, a push in the other does not", async () => {
    const w = window2();
    try {
      await settle();
      const before = history.length;
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      expect(location.pathname).toBe('/c/1');
      expect(history.length).toBe(before + 1);
      touch(1);
      navigationPush({ kind: 'c', id: 'quiet' });
      await settle();
      expect(location.pathname).toBe('/c/1');
      expect(history.length).toBe(before + 1);
      // The other panel becomes the active one: the bar follows it, without a new entry.
      w.activate('b');
      await settle();
      expect(location.pathname).toBe('/c/quiet');
      expect(history.length).toBe(before + 1);
      navigationPush({ kind: 'page', n: 8 });
      await settle();
      expect(location.pathname).toBe('/page/8');
    } finally {
      w.dispose();
    }
  });

  it("gives the browser's Back and Forward to the active panel", async () => {
    const w = window2();
    try {
      await settle();
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      navigationPush({ kind: 'c', id: '2' });
      touch(1);
      navigationPush({ kind: 'c', id: 'b1' });
      await settle();
      w.activate('b');
      await settle();
      // The browser entry for the screen before belongs to panel A; B is the active panel, so B goes back one screen.
      history.back();
      await later();
      expect([front(0), front(1)]).toEqual(['c:2', 'home:']);
      expect(location.pathname).toBe('/');
      history.forward();
      await later();
      expect([front(0), front(1)]).toEqual(['c:2', 'c:b1']);
      expect(location.pathname).toBe('/c/b1');
    } finally {
      w.dispose();
    }
  });

  it('writes nothing for a panel that is not active, even when it was the last used', async () => {
    const w = window2();
    try {
      await settle();
      touch(1);
      navigationPush({ kind: 'c', id: 'hidden' });
      navigationBack();
      await settle();
      expect(location.pathname).toBe('/');
    } finally {
      w.dispose();
    }
  });
});

describe('the scroll of a panel is its own', () => {
  it("keeps each panel's places apart, by the panel and the entry", async () => {
    const style = document.createElement('style');
    style.textContent = '.bl-scroll { overflow-y: auto; }';
    document.head.appendChild(style);
    const w = window2();
    try {
      await settle();
      const scroller = (panel: number) =>
        stacks()[panel]!.querySelector<HTMLElement>(
          '.bl-navigation-screen:not([hidden]) .bl-scroll',
        )!;
      scroller(0).scrollTop = 120;
      scroller(1).scrollTop = 40;
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      // Panel B did not move; A came back to its screen at 120 and B's place is untouched.
      expect(scroller(1).scrollTop).toBe(40);
      navigationBack();
      await settle();
      for (let i = 0; i < 8; i++) await frame();
      expect(scroller(0).scrollTop).toBe(120);
      expect(scroller(1).scrollTop).toBe(40);
      // Kept for a remake of the panel (the session's storage), under the panel's own name.
      window.dispatchEvent(new Event('pagehide'));
      // (and the page's own horizontal place, which is no panel's: how far the Deck is scrolled across)
      expect(Object.keys(sessionStorage).sort()).toEqual([
        'bloom.scroll.a',
        'bloom.scroll.b',
        'bloom.scroll.left',
      ]);
      expect(JSON.parse(sessionStorage.getItem('bloom.scroll.a')!)).toMatchObject({
        'a-0': [-1, 0, -1, 120],
      });
    } finally {
      w.dispose();
      style.remove();
    }
  });
});

describe('a host that keeps the places of a panel (`scroll:`, `onScroll:`)', () => {
  const style = document.createElement('style');
  beforeEach(() => {
    style.textContent = '.bl-scroll { overflow-y: auto; }';
    document.head.appendChild(style);
  });
  afterEach(() => style.remove());
  const scroller = (panel: number) =>
    stacks()[panel]!.querySelector<HTMLElement>('.bl-navigation-screen:not([hidden]) .bl-scroll')!;

  it('is told the place of a screen when it is left, with the others the host holds, and it is the host that is restored from', async () => {
    const told: Record<string, readonly number[]>[] = [];
    // The workspace holds a place for the root of panel `a` already (a reload, another device).
    let held: Record<string, readonly number[]> | undefined = { 'a-0': [-1, 0, -1, 90] };
    const w = window2({
      scroll: () => held,
      onScroll: (places) => {
        told.push(places);
        held = places;
      },
    });
    try {
      await settle();
      for (let i = 0; i < 8; i++) await frame();
      // The root is drawn where the host's workspace says (90), not where the session left it (nothing).
      expect(scroller(0).scrollTop).toBe(90);
      scroller(0).scrollTop = 150;
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      expect(told.at(-1)).toEqual({ 'a-0': [-1, 0, -1, 150] });
      navigationBack();
      await settle();
      for (let i = 0; i < 8; i++) await frame();
      expect(scroller(0).scrollTop).toBe(150);
      // Panel `b` has no host: its places are the session's, and nothing is told about them.
      scroller(1).scrollTop = 30;
      touch(1);
      navigationPush({ kind: 'c', id: '2' });
      await settle();
      expect(told.every((places) => !('b-0' in places))).toBe(true);
    } finally {
      w.dispose();
    }
  });

  it("restores from another workspace's places when the host's change (a viewer, a synced device), not from what this session left", async () => {
    let held: Record<string, readonly number[]> | undefined = { 'a-0': [-1, 0, -1, 100] };
    const w = window2({ scroll: () => held, onScroll: (places) => (held = places) });
    try {
      await settle();
      scroller(0).scrollTop = 100;
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      // The viewer changed: the workspace they have holds 20 for the root, and the places this session left are not theirs.
      held = { 'a-0': [-1, 0, -1, 20] };
      navigationBack();
      await settle();
      for (let i = 0; i < 8; i++) await frame();
      expect(scroller(0).scrollTop).toBe(20);
      // The next place written goes onto theirs, not onto the other viewer's.
      scroller(0).scrollTop = 35;
      navigationPush({ kind: 'c', id: '3' });
      await settle();
      expect(held).toMatchObject({ 'a-0': [-1, 0, -1, 35] });
    } finally {
      w.dispose();
    }
  });

  it('is told once more when the page is hidden, for a reload to come back to it', async () => {
    const told: Record<string, readonly number[]>[] = [];
    const w = window2({ scroll: () => told.at(-1), onScroll: (places) => told.push(places) });
    try {
      await settle();
      scroller(0).scrollTop = 70;
      window.dispatchEvent(new Event('pagehide'));
      expect(told.at(-1)).toEqual({ 'a-0': [-1, 0, -1, 70] });
      scroller(0).scrollTop = 71;
      Object.defineProperty(document, 'visibilityState', {
        configurable: true,
        get: () => 'hidden',
      });
      document.dispatchEvent(new Event('visibilitychange'));
      expect(told.at(-1)).toEqual({ 'a-0': [-1, 0, -1, 71] });
    } finally {
      Reflect.deleteProperty(document, 'visibilityState');
      w.dispose();
    }
  });
});

describe('a screen coming in', () => {
  it('is said to a screen reader and takes the focus when the panel it is in is the one the person used', async () => {
    const w = window2();
    try {
      await settle();
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      await Promise.resolve();
      const live = stacks()[0]!.querySelector('[role="status"]');
      expect(live?.getAttribute('aria-live')).toBe('polite');
      expect(live?.textContent).toBe('c');
      // The screen pushed is in a box of its own, the one in sight, and it came forward.
      const screen = stacks()[0]!.querySelector(
        '.bl-navigation-screen:not([hidden])',
      ) as HTMLElement;
      expect(screen.getAttribute('data-direction')).toBe('forward');
      expect(document.activeElement).toBe(screen.firstElementChild);
      expect(stacks()[1]!.querySelector('[role="status"]')?.textContent).toBe('');
    } finally {
      w.dispose();
    }
  });

  it('leaves the focus of a field outside the panel where it is', async () => {
    const field = document.createElement('input');
    document.body.appendChild(field);
    const w = window2();
    try {
      await settle();
      field.focus();
      touch(0);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      expect(document.activeElement).toBe(field);
    } finally {
      w.dispose();
    }
  });
});

describe('a page of one stack stays as it was', () => {
  it("has no panel: its stack is the browser's, Forward comes back to what Back left", async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationPush({ kind: 'c', id: '1' });
      navigationPush({ kind: 'c', id: '2' });
      await settle();
      expect(location.pathname).toBe('/c/2');
      navigationGo(-2);
      await later();
      expect(location.pathname).toBe('/');
      expect(navigationCanGoForward()).toBe(true);
      navigationForward();
      await later();
      expect(location.pathname).toBe('/c/1');
      expect(document.querySelector('.bl-navigation-screens')?.textContent).toContain('c:1');
    } finally {
      dispose();
    }
  });
});
