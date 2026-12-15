/** @jest-environment jsdom */

import {
  $r,
  $signal,
  installRoutes,
  m$defaultScrollAnchor,
  m$itemKey,
  mount,
  m$title,
  Text,
  VirtualList,
  VStack,
} from '../index';
import {
  $redirect,
  navigationAddress,
  navigationBack,
  navigationCanGoBack,
  navigationHref,
  navigationPush,
  navigationReplace,
  navigationRoot,
  routeOfPath,
  routePath,
  scrollToAction,
  scrollToTopAction,
} from '../navigator';
import { FAB } from '../bottom-bar';
import { HIDDEN, m$bottomToolbarMode } from '../bottom-toolbar-mode';
import { Icon } from '../nodes';
import { traversed } from './traversal';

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
    agents: [{ label: 'id', type: 'String?' }],
    page: [{ label: 'n', type: 'Int' }],
    trendGraph: [],
    search: [],
    compose: [],
  },
  tabs: [
    { case: 'home', title: 'Home', icon: 'home' },
    { case: 'search', title: 'Search', icon: 'search' },
  ],
};
const glyphs = { home: ['M1 1', 'M2 2'], search: ['M3 3'], add: ['M4 4'] } as const;
const tabs = [
  { route: { kind: 'home' }, title: 'Home', icon: 'home' },
  { route: { kind: 'search' }, title: 'Search', icon: 'search' },
];
/** The bar's action as an app hands it (`NavigationStack(action: FAB(Icon(.add)).label("Compose").onPress { push(.compose) })`): its own view. */
const compose = () => {
  const button = FAB(Icon('M4 4'));
  button.setAttribute('aria-label', 'Compose');
  button.addEventListener('click', () => navigationPush({ kind: 'compose' }));
  return button;
};

// A screen reads its route's values where it draws them, as a compiled one does: a screen that stays for another address of its case draws the new ones.
const screen = (route: { kind: string; [label: string]: unknown }) =>
  m$title(VStack(Text($r(() => `${route.kind}:${String(route.id ?? route.n ?? '')}`))), route.kind);

const settle = () => traversed();
/** The app has a press once the control's mark of it is painted (`choice.ts`): a frame, or the wait a page without frames gets. */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));
const shown = () => inSight(document.querySelector('.bl-navigation-stack'));

beforeEach(() => {
  installRoutes(table, glyphs);
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
});

describe('routes and paths', () => {
  it('writes the values an address has no segment for as its query, and reads them back', () => {
    installRoutes(
      {
        root: 'home',
        paths: { feedView: '/feeds/view' },
        routes: {
          home: [],
          feedView: [{ label: 'descriptor', type: 'String' }],
          page: [{ label: 'n', type: 'Int' }],
        },
        tabs: [],
      } as never,
      glyphs,
    );
    expect(routePath({ kind: 'feedView', descriptor: 'trending' })).toBe(
      '/feeds/view?descriptor=trending',
    );
    expect(routeOfPath('/feeds/view?descriptor=trending')).toEqual({
      kind: 'feedView',
      descriptor: 'trending',
    });
    expect(routeOfPath('/feeds/view?descriptor=a%20b#x')).toEqual({
      kind: 'feedView',
      descriptor: 'a b',
    });
    // A value that is not optional and is not in the query names no route.
    expect(routeOfPath('/feeds/view')).toBeUndefined();
    // A path value is still the path's.
    expect(routePath({ kind: 'page', n: 3 })).toBe('/page/3');
  });

  it('reads and writes a query value under the name its address gives it, a keyword or no identifier included', () => {
    installRoutes(
      {
        root: 'home',
        paths: { login: '/login?screen=:startsAt&redirect-uri=:redirect' },
        routes: {
          home: [],
          login: [
            { label: 'error', type: 'String?' },
            { label: 'startsAt', type: 'String?' },
            { label: 'redirect', type: 'String?' },
          ],
        },
        tabs: [],
      } as never,
      glyphs,
    );
    expect(
      routePath({
        kind: 'login',
        error: 'x',
        startsAt: 'signup',
        redirect: 'https://a.example/cb',
      }),
    ).toBe('/login?error=x&screen=signup&redirect-uri=https%3A%2F%2Fa.example%2Fcb');
    expect(routeOfPath('/login?screen=signup&redirect-uri=https%3A%2F%2Fa.example%2Fcb')).toEqual({
      kind: 'login',
      startsAt: 'signup',
      redirect: 'https://a.example/cb',
    });
    // The label is no name in the address: `?startsAt=` is not read.
    expect(routeOfPath('/login?startsAt=signup')).toEqual({ kind: 'login' });
    expect(routePath({ kind: 'login' })).toBe('/login');
  });

  it('writes a case as its path and reads the path back', () => {
    expect(routePath({ kind: 'home' })).toBe('/');
    expect(routePath({ kind: 'c', id: 'a b' })).toBe('/c/a%20b');
    expect(routePath({ kind: 'trendGraph' })).toBe('/trend-graph');
    expect(routePath({ kind: 'agents', id: undefined })).toBe('/agents');
    expect(routeOfPath('/c/a%20b')).toEqual({ kind: 'c', id: 'a b' });
    expect(routeOfPath('/agents')).toEqual({ kind: 'agents' });
    expect(routeOfPath('/agents/gus')).toEqual({ kind: 'agents', id: 'gus' });
    expect(routeOfPath('/page/3')).toEqual({ kind: 'page', n: 3 });
    expect(routeOfPath('/trend-graph')).toEqual({ kind: 'trendGraph' });
    expect(routeOfPath('/nowhere')).toBeUndefined();
    expect(routeOfPath('/c')).toBeUndefined();
    expect(navigationHref({ kind: 'c', id: '9' })).toBe('/c/9');
  });

  it('leaves the Optional last values off an address, the last first (`[[postId]]/[[mediaIndex]]`)', () => {
    installRoutes(
      {
        root: 'home',
        paths: { clip: '/clips/:postId/:mediaIndex', at: '/@:handle/:tab' },
        routes: {
          home: [],
          clip: [
            { label: 'postId', type: 'String?' },
            { label: 'mediaIndex', type: 'Int?' },
          ],
          at: [
            { label: 'handle', type: 'String' },
            { label: 'tab', type: 'String?' },
          ],
        },
        tabs: [],
      } as never,
      glyphs,
    );
    expect(routeOfPath('/clips')).toEqual({ kind: 'clip' });
    expect(routeOfPath('/clips/42')).toEqual({ kind: 'clip', postId: '42' });
    expect(routeOfPath('/clips/42/1')).toEqual({ kind: 'clip', postId: '42', mediaIndex: 1 });
    expect(routeOfPath('/clips/42/1/x')).toBeUndefined();
    expect(routePath({ kind: 'clip' })).toBe('/clips');
    expect(routePath({ kind: 'clip', postId: '42' })).toBe('/clips/42');
    expect(routePath({ kind: 'clip', postId: '42', mediaIndex: 1 })).toBe('/clips/42/1');
    // A required value is never left off.
    expect(routeOfPath('/@ada')).toEqual({ kind: 'at', handle: 'ada' });
    expect(routeOfPath('/@')).toBeUndefined();
  });
});

describe('the stack', () => {
  it('draws the root, pushes over it, goes back with the browser, and replaces', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      expect(shown()).toContain('home:');
      expect(navigationCanGoBack()).toBe(false);
      navigationPush({ kind: 'c', id: '42' });
      await settle();
      expect(location.pathname).toBe('/c/42');
      expect(shown()).toContain('c:42');
      expect(shown()).not.toContain('home:');
      expect(navigationCanGoBack()).toBe(true);
      // A pushed screen with a title draws Back in its top toolbar, which goes back.
      const back = document.querySelector<HTMLElement>(
        '.bl-navigation-screen:not([hidden]) .bl-top-toolbar-back',
      );
      expect(back).not.toBeNull();
      navigationReplace({ kind: 'c', id: '43' });
      await settle();
      expect(location.pathname).toBe('/c/43');
      expect(shown()).toContain('c:43');
      navigationBack();
      await traversed(20);
      expect(location.pathname).toBe('/');
      expect(shown()).toContain('home:');
      expect(
        document.querySelector('.bl-navigation-screen:not([hidden]) .bl-top-toolbar-back'),
      ).toBeNull();
    } finally {
      dispose();
    }
  });

  it('draws no Back on the root pushed again over another screen (a sidebar Home pressed from a post)', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationPush({ kind: 'c', id: '42' });
      await settle();
      expect(
        document.querySelector('.bl-navigation-screen:not([hidden]) .bl-top-toolbar-back'),
      ).not.toBeNull();
      navigationPush({ kind: 'home' });
      await settle();
      expect(location.pathname).toBe('/');
      expect(shown()).toContain('home:');
      // The browser's Back still goes to the post; the root's toolbar has none of its own.
      expect(navigationCanGoBack()).toBe(true);
      expect(
        document.querySelector('.bl-navigation-screen:not([hidden]) .bl-top-toolbar-back'),
      ).toBeNull();
    } finally {
      dispose();
    }
  });

  it('opens the screen a link names, with the root under it', async () => {
    history.replaceState(null, '', '/c/7');
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      expect(shown()).toContain('c:7');
      expect(navigationCanGoBack()).toBe(true);
    } finally {
      dispose();
    }
  });

  it("makes the browser's tape the stack's at a link, so Back goes to the root and not out of the app", async () => {
    history.replaceState(null, '', '/c/7');
    const before = history.length;
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      // The entry the page stood on became the root's and the screen is pushed over it.
      expect(history.length).toBe(before + 1);
      expect(location.pathname).toBe('/c/7');
      navigationBack();
      await traversed(50);
      expect(location.pathname).toBe('/');
      expect(shown()).toContain('home:');
    } finally {
      dispose();
    }
  });

  it("keeps the address's fragment on the entry the page was opened at (a secret a link hands the page)", async () => {
    history.replaceState(null, '', '/c/7#cs=cs_7_secret');
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      expect(location.pathname).toBe('/c/7');
      expect(location.hash).toBe('#cs=cs_7_secret');
    } finally {
      dispose();
    }
  });
});

describe('a case that redirects (`@redirect("/")`)', () => {
  const redirecting = {
    root: 'home',
    redirects: { deck: '/' },
    routes: { home: [], deck: [], c: [{ label: 'id', type: 'String' }] },
    tabs: [],
  };
  const drawn: string[] = [];
  const seen = (route: { kind: string; [label: string]: unknown }) => {
    drawn.push(route.kind);
    return screen(route);
  };
  beforeEach(() => {
    installRoutes(redirecting as never);
    drawn.length = 0;
  });

  it('opens at the target with no entry added to the browser: its screen is drawn once, then replaced', async () => {
    history.replaceState(null, '', '/deck');
    const before = history.length;
    const dispose = mount(() => navigationRoot([], [], undefined, seen), document.body);
    try {
      await settle();
      // The redirecting screen appeared (the app's effect on it ran) and was replaced by the root: nothing was seeded under it, nothing pushed.
      expect(drawn).toEqual(['deck', 'home']);
      expect(location.pathname).toBe('/');
      expect(history.length).toBe(before);
      expect(shown()).toContain('home:');
      expect(navigationCanGoBack()).toBe(false);
    } finally {
      dispose();
    }
  });

  it('replaces the entry it was pushed as: the stack keeps the screen under it and goes to the target', async () => {
    history.replaceState(null, '', '/c/1');
    const dispose = mount(() => navigationRoot([], [], undefined, seen), document.body);
    try {
      await settle();
      navigationPush({ kind: 'deck' });
      await settle();
      expect(drawn.slice(-2)).toEqual(['deck', 'home']);
      expect(location.pathname).toBe('/');
      navigationBack();
      await traversed(20);
      expect(location.pathname).toBe('/c/1');
    } finally {
      dispose();
    }
  });
});

describe('a catch-all (`*rest`) and a not-found route (file routes)', () => {
  const catchAll = {
    root: 'home',
    paths: { c: '/c/:id', docs: '/docs/*rest', notFound: '/*path' },
    routes: {
      home: [],
      c: [{ label: 'id', type: 'String' }],
      docs: [{ label: 'rest', type: '[String]' }],
      notFound: [{ label: 'path', type: '[String]' }],
    },
    tabs: [],
  };
  beforeEach(() => installRoutes(catchAll as never));

  it('holds the rest of the path, one segment or more, and writes it back', () => {
    expect(routeOfPath('/docs/guides/start')).toEqual({ kind: 'docs', rest: ['guides', 'start'] });
    expect(routePath({ kind: 'docs', rest: ['a b', 'c'] })).toBe('/docs/a%20b/c');
    // `/docs` alone is not the catch-all's: it holds one segment at least, so the not-found route takes it.
    expect(routeOfPath('/docs')).toEqual({ kind: 'notFound', path: ['docs'] });
  });

  it('tries a catch-all after the other routes, and one at the top after every other', () => {
    expect(routeOfPath('/c/1')).toEqual({ kind: 'c', id: '1' });
    expect(routeOfPath('/nothing/here')).toEqual({ kind: 'notFound', path: ['nothing', 'here'] });
    expect(routeOfPath('/')).toEqual({ kind: 'home' });
  });
});

describe('`Redirect(to:)`', () => {
  const routes = {
    root: 'home',
    routes: { home: [], gate: [], c: [{ label: 'id', type: 'String' }] },
    tabs: [],
  };
  beforeEach(() => installRoutes(routes as never));

  it('draws nothing and puts the route the path names in place of the screen in front', async () => {
    history.replaceState(null, '', '/c/1');
    const draw = (route: { kind: string; [label: string]: unknown }) =>
      route.kind === 'gate' ? $redirect('/c/2') : screen(route);
    const dispose = mount(() => navigationRoot([], [], undefined, draw), document.body);
    try {
      await settle();
      navigationPush({ kind: 'gate' });
      await settle();
      expect(location.pathname).toBe('/c/2');
      expect(shown()).toContain('c:2');
      // It replaced the gate: Back goes to the screen under it.
      navigationBack();
      await traversed(20);
      expect(location.pathname).toBe('/c/1');
    } finally {
      dispose();
    }
  });
});

describe('the tab bar', () => {
  const bar = () => document.querySelector<HTMLElement>('.bl-bottom-bar');
  const tabButtons = () => [...document.querySelectorAll<HTMLElement>('.bl-bottom-tab')];

  it('a press on the tab in front at its root is its reselect, a press on another tab still switches', async () => {
    let reselected = 0;
    const withReselect = [{ ...tabs[0]!, reselect: () => (reselected += 1) }, tabs[1]!];
    const dispose = mount(() => navigationRoot(withReselect, [], undefined, screen), document.body);
    try {
      await settle();
      tabButtons()[0]!.click();
      await painted();
      expect(reselected).toBe(1);
      expect(location.pathname).toBe('/');
      tabButtons()[1]!.click();
      await painted();
      expect(location.pathname).toBe('/search');
      tabButtons()[0]!.click();
      await painted();
      expect(location.pathname).toBe('/');
      expect(reselected).toBe(1);
    } finally {
      dispose();
    }
  });

  it('one request takes the screen back to its very top: the tab pressed again away from the top, and @Environment(\\.scrollToTop)', async () => {
    let reselected = 0;
    let scrollToTop: (() => boolean) | undefined;
    const withReselect = [{ ...tabs[0]!, reselect: () => (reselected += 1) }, tabs[1]!];
    // A screen whose view reads the action where it is built, as a compiled `@Environment(\.scrollToTop) var scrollToTop` does.
    const reading = (route: { kind: string; [label: string]: unknown }) => {
      scrollToTop = scrollToTopAction();
      return screen(route);
    };
    const page = (document.scrollingElement ?? document.documentElement) as HTMLElement;
    let top = 0;
    const scrolls: number[] = [];
    Object.defineProperty(page, 'scrollTop', {
      configurable: true,
      get: () => top,
      set: (v: number) => (top = v),
    });
    const scrollTo = jest.fn((options: ScrollToOptions) => {
      scrolls.push(options.top ?? 0);
      top = options.top ?? 0;
    });
    Object.defineProperty(page, 'scrollTo', { configurable: true, value: scrollTo });
    const dispose = mount(
      () => navigationRoot(withReselect, [], undefined, reading),
      document.body,
    );
    try {
      await settle();
      // Read down the page: the screen's own request takes it back to the top (its header included), and reselects nothing.
      top = 640;
      expect(scrollToTop!()).toBe(true);
      expect(scrolls).toEqual([0]);
      expect(reselected).toBe(0);
      // At the top it has nothing to do.
      expect(scrollToTop!()).toBe(false);
      expect(scrolls).toEqual([0]);
      // The tab pressed again makes the same request first: down the page it goes to the top, at the top it is the reselect.
      await painted();
      top = 300;
      document.dispatchEvent(new Event('scroll'));
      window.dispatchEvent(new Event('scroll'));
      await painted();
      tabButtons()[0]!.click();
      await painted();
      expect(scrolls).toEqual([0, 0]);
      expect(reselected).toBe(0);
      tabButtons()[0]!.click();
      await painted();
      expect(reselected).toBe(1);
    } finally {
      dispose();
      delete (page as unknown as Record<string, unknown>).scrollTop;
      delete (page as unknown as Record<string, unknown>).scrollTo;
    }
  });

  it("@Environment(\\.scrollTo) takes the screen's list that holds a row to it, says whether one did, and keeps nothing for later", async () => {
    // A conversation (a list that starts from its end, rows keyed by their message's id) whose messages arrive after the screen is drawn.
    const [messages, setMessages] = $signal<readonly { id: string; text: string }[]>([]);
    const [others] = $signal<readonly string[]>(['x', 'y']);
    let scrollTo: ((id: string) => boolean) | undefined;
    const thread = () => {
      scrollTo = scrollToAction();
      return VStack(
        // Another list of the screen, with rows of its own.
        m$itemKey(
          VirtualList(others, ({ item }) => Text(item)),
          (item: string) => item,
        ),
        m$defaultScrollAnchor(
          VirtualList(messages, ({ item }) => Text(item.text)),
          'bottom',
        ),
      );
    };
    const seen: { id: string | undefined; options: ScrollIntoViewOptions | undefined }[] = [];
    const real = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = function (
      this: Element,
      options?: boolean | ScrollIntoViewOptions,
    ) {
      seen.push({
        id: (this as HTMLElement).dataset.blId,
        options: options as ScrollIntoViewOptions,
      });
    };
    const realMedia = window.matchMedia;
    let reduced = false;
    window.matchMedia = ((query: string) =>
      ({
        matches: reduced && query.includes('reduce'),
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }) as unknown as MediaQueryList) as typeof window.matchMedia;
    const dispose = mount(() => navigationRoot([], [], undefined, thread), document.body);
    try {
      await settle();
      // Before the messages arrive no list holds the row: nothing moves, and the request is not kept.
      expect(scrollTo!('m2')).toBe(false);
      setMessages([
        { id: 'm1', text: 'one' },
        { id: 'm2', text: 'two' },
        { id: 'm3', text: 'three' },
      ]);
      await painted();
      expect(seen).toEqual([]);
      // Asked again once they are there, it goes to the row (found in the list's data, its row drawn first), smoothly, to the top of the view.
      expect(scrollTo!('m2')).toBe(true);
      await painted();
      expect(seen).toEqual([{ id: 'm2', options: { block: 'start', behavior: 'smooth' } }]);
      // An id no list holds: false, nothing moves.
      expect(scrollTo!('nope')).toBe(false);
      // Another list of the screen that holds the row is the one taken there.
      expect(scrollTo!('y')).toBe(true);
      await painted();
      expect(seen.map((s) => s.id)).toEqual(['m2', 'y']);
      // A message the app gives and asks for in the same breath: its row is built in the list's next pass, then gone to.
      setMessages([...messages(), { id: 'm4', text: 'four' }]);
      expect(scrollTo!('m4')).toBe(true);
      await painted();
      expect(seen.map((s) => s.id)).toEqual(['m2', 'y', 'm4']);
      // With less motion asked for, at once.
      reduced = true;
      expect(scrollTo!('m1')).toBe(true);
      await painted();
      expect(seen[seen.length - 1]).toEqual({
        id: 'm1',
        options: { block: 'start', behavior: 'auto' },
      });
    } finally {
      dispose();
      Element.prototype.scrollIntoView = real;
      window.matchMedia = realMedia;
    }
  });

  it('draws the tabs under the page, switches by replacing it, and keeps them on a pushed screen that asks for nothing', async () => {
    const dispose = mount(() => navigationRoot(tabs, [], compose(), screen), document.body);
    try {
      await settle();
      expect(tabButtons().map((b) => b.getAttribute('aria-label'))).toEqual(['Home', 'Search']);
      expect(tabButtons().map((b) => b.getAttribute('aria-selected'))).toEqual(['true', 'false']);
      expect(shown()).toContain('home:');
      tabButtons()[1]!.click();
      await painted();
      expect(location.pathname).toBe('/search');
      expect(shown()).toContain('search:');
      expect(tabButtons().map((b) => b.getAttribute('aria-selected'))).toEqual(['false', 'true']);
      expect(navigationCanGoBack()).toBe(false);
      // The bar's action goes to its route over the page, and the bar stays (`.tabs`: a pushed screen that asks for nothing, as a post's
      // detail or a profile keeps the tab bar).
      const one = bar()!;
      document.querySelector<HTMLElement>('.bl-fab')!.click();
      await settle();
      expect(shown()).toContain('compose:');
      expect(bar()).toBe(one);
      expect(bar()!.dataset.mode).toBe('tabs');
      expect(bar()!.inert).toBe(false);
      expect(document.querySelector('.bl-fab')!.getAttribute('aria-label')).toBe('Compose');
      navigationBack();
      await traversed(20);
      expect(shown()).toContain('search:');
      expect(bar()).toBe(one);
      expect(bar()!.dataset.mode).toBe('tabs');
    } finally {
      dispose();
    }
  });

  it('hides the bar under a full-screen route that declares `.hidden`, and under a sheet of the stack', async () => {
    const draw = (route: { kind: string }) =>
      route.kind === 'compose' ? m$bottomToolbarMode(screen(route), HIDDEN) : screen(route);
    const dispose = mount(
      () => navigationRoot(tabs, [{ kind: 'trendGraph' }], compose(), draw),
      document.body,
    );
    try {
      await settle();
      const one = bar()!;
      expect(one.dataset.mode).toBe('tabs');
      document.querySelector<HTMLElement>('.bl-fab')!.click();
      await settle();
      expect(shown()).toContain('compose:');
      expect(bar()).toBe(one);
      expect(one.dataset.mode).toBe('hidden');
      expect(one.inert).toBe(true);
      navigationBack();
      await traversed(20);
      expect(one.dataset.mode).toBe('tabs');
      navigationPush({ kind: 'trendGraph' });
      await settle();
      expect(shown()).toContain('trendGraph:');
      expect(one.dataset.mode).toBe('hidden');
      navigationBack();
      await traversed(20);
      expect(one.dataset.mode).toBe('tabs');
    } finally {
      dispose();
    }
  });

  it('opens a link to a tab as that page alone', async () => {
    history.replaceState(null, '', '/search');
    const dispose = mount(() => navigationRoot(tabs, [], undefined, screen), document.body);
    try {
      await settle();
      expect(shown()).toContain('search:');
      expect(navigationCanGoBack()).toBe(false);
      expect(tabButtons()[1]!.getAttribute('aria-selected')).toBe('true');
    } finally {
      dispose();
    }
  });
});

describe('an enum of names', () => {
  it('gives the program its routes as the names the compiler emits for a case that holds no value', async () => {
    installRoutes({ root: 'index', routes: { index: [], detail: [] }, tabs: [] });
    history.replaceState(null, '', '/');
    const seen: unknown[] = [];
    const dispose = mount(
      (() =>
        navigationRoot([], [], undefined, (route: unknown) => {
          seen.push(route);
          return Text(String(route));
        })) as never,
      document.body,
    );
    await settle();
    expect(seen).toEqual(['index']);
    navigationPush('detail');
    await settle();
    expect(seen).toEqual(['index', 'detail']);
    expect(location.pathname).toBe('/detail');
    expect(navigationHref('detail')).toBe('/detail');
    dispose();
  });
});

describe('a page opened on a deep address', () => {
  it('draws that route over the root, and back goes to the root', async () => {
    history.replaceState(null, '', '/agents/p2');
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      expect(shown()).toContain('agents:');
      expect(navigationCanGoBack()).toBe(true);
      expect(location.pathname).toBe('/agents/p2');
    } finally {
      dispose();
    }
  });

  it('gives Back to a screen at the foot that is not the root, which puts the root in its place; a tab page has none', async () => {
    const dispose = mount(() => navigationRoot(tabs, [], undefined, screen), document.body);
    try {
      await settle();
      // A tab's page in place of the root: no Back.
      navigationReplace({ kind: 'search' });
      await settle();
      expect(shown()).toContain('search:');
      expect(navigationCanGoBack()).toBe(false);
      expect(
        document.querySelector('.bl-navigation-screen:not([hidden]) .bl-top-toolbar-back'),
      ).toBeNull();
      // Another screen in its place (a link that replaces): it is not the stack's root, so it has Back, though nothing is under it.
      navigationReplace({ kind: 'c', id: '9' });
      await settle();
      expect(location.pathname).toBe('/c/9');
      expect(navigationCanGoBack()).toBe(true);
      const back = document.querySelector<HTMLElement>(
        '.bl-navigation-screen:not([hidden]) .bl-top-toolbar-back',
      );
      expect(back).not.toBeNull();
      const before = history.length;
      back!.click();
      await settle();
      // The root replaces it: the address is the root's and the browser's tape does not grow.
      expect(location.pathname).toBe('/');
      expect(history.length).toBe(before);
      expect(shown()).toContain('home:');
      expect(navigationCanGoBack()).toBe(false);
      expect(
        document.querySelector('.bl-navigation-screen:not([hidden]) .bl-top-toolbar-back'),
      ).toBeNull();
    } finally {
      dispose();
    }
  });

  it('says the page is not found for an address the app has no route for, and goes to the start from it', async () => {
    history.replaceState(null, '', '/nowhere/at/all');
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      expect(document.querySelector('.bl-not-found-title')?.textContent).toBe('Page not found');
      expect(document.querySelector('.bl-not-found-text')?.textContent).toBe('/nowhere/at/all');
      // The address stays what was typed: a reload shows the same.
      expect(location.pathname).toBe('/nowhere/at/all');
      (document.querySelector('.bl-not-found-home') as HTMLElement).click();
      await settle();
      expect(location.pathname).toBe('/');
      expect(shown()).toContain('home:');
    } finally {
      dispose();
    }
  });

  it('follows the base the page is served under', async () => {
    (globalThis as { __bloomApp?: unknown }).__bloomApp = { base: '/app/' };
    try {
      expect(routePath({ kind: 'c', id: '7' })).toBe('/app/c/7');
      expect(routePath({ kind: 'home' })).toBe('/app/');
      history.replaceState(null, '', '/app/c/7');
      const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
      try {
        await settle();
        expect(shown()).toContain('c:7');
        navigationPush({ kind: 'page', n: 3 });
        await settle();
        expect(location.pathname).toBe('/app/page/3');
      } finally {
        dispose();
      }
    } finally {
      delete (globalThis as { __bloomApp?: unknown }).__bloomApp;
    }
  });
});

describe('a case at an address of its own', () => {
  const own = {
    root: 'alia',
    routes: {
      alia: [],
      c: [{ label: 'id', type: 'String' }],
      gemie: [{ label: 'username', type: 'String' }],
      gemieDetails: [{ label: 'username', type: 'String' }],
    },
    paths: { gemie: '/@:username', gemieDetails: '/@:username/details' },
    tabs: [],
  };

  it('is drawn at it, with its `@` as written and its values encoded', () => {
    installRoutes(own);
    expect(routePath({ kind: 'gemie', username: 'pepe' })).toBe('/@pepe');
    expect(routePath({ kind: 'gemieDetails', username: 'pepe' })).toBe('/@pepe/details');
    expect(routePath({ kind: 'gemie', username: 'a b' })).toBe('/@a%20b');
    // A handle with an instance keeps its own `@`, as the address people link to spells it, and is read back from either spelling.
    expect(routePath({ kind: 'gemie', username: 'ana@mastodon.social' })).toBe(
      '/@ana@mastodon.social',
    );
    expect(routePath({ kind: 'gemieDetails', username: 'ana@mastodon.social' })).toBe(
      '/@ana@mastodon.social/details',
    );
    // A case with no address of its own is as it was.
    expect(routePath({ kind: 'c', id: 'preview-alia' })).toBe('/c/preview-alia');
  });

  it('is found by its address, however it was typed, and by the case name still', () => {
    installRoutes(own);
    expect(routeOfPath('/@pepe')).toEqual({ kind: 'gemie', username: 'pepe' });
    expect(routeOfPath('/@pepe/details')).toEqual({ kind: 'gemieDetails', username: 'pepe' });
    expect(routeOfPath('/@a%20b')).toEqual({ kind: 'gemie', username: 'a b' });
    expect(routeOfPath('/%40pepe')).toEqual({ kind: 'gemie', username: 'pepe' });
    expect(routeOfPath('/@ana@mastodon.social')).toEqual({
      kind: 'gemie',
      username: 'ana@mastodon.social',
    });
    expect(routeOfPath('/@ana%40mastodon.social')).toEqual({
      kind: 'gemie',
      username: 'ana@mastodon.social',
    });
    expect(routeOfPath('/%40pepe/details')).toEqual({ kind: 'gemieDetails', username: 'pepe' });
    expect(routeOfPath('/c/preview-alia')).toEqual({ kind: 'c', id: 'preview-alia' });
    expect(routeOfPath('/@pepe/other')).toBeUndefined();
    expect(routeOfPath('/@')).toBeUndefined();
    expect(routeOfPath('/')).toEqual({ kind: 'alia' });
  });

  it('follows the browser: a push writes the address, a reload at it draws the same screen', async () => {
    installRoutes(own);
    const host = document.body.appendChild(document.createElement('div'));
    window.history.replaceState(null, '', '/@mira/details');
    const dispose = mount(
      () =>
        navigationRoot([], [], undefined, (route: { kind: string; [k: string]: unknown }) =>
          m$title(VStack(Text(`${route.kind}:${String(route.username ?? '')}`)), route.kind),
        ),
      host,
    );
    try {
      await settle();
      expect(host.textContent).toContain('gemieDetails:mira');
      navigationPush({ kind: 'gemie', username: 'pepe' });
      await settle();
      expect(window.location.pathname).toBe('/@pepe');
      expect(host.textContent).toContain('gemie:pepe');
    } finally {
      dispose();
      host.remove();
      window.history.replaceState(null, '', '/');
    }
  });
});

describe('which case an address names', () => {
  const table = {
    root: 'alia',
    routes: {
      alia: [],
      settings: [],
      agents: [],
      // Declared before the static routes it could swallow, and still tried after them.
      anything: [{ label: 'slug', type: 'String' }],
      c: [{ label: 'id', type: 'String' }],
      gemie: [{ label: 'handle', type: 'String' }],
      gemieDetails: [{ label: 'handle', type: 'String' }],
      agentNew: [],
      agent: [{ label: 'id', type: 'Int' }],
      search: [{ label: 'query', type: 'String?' }],
      plan: [{ label: 'tier', type: 'String', oneOf: ['free', 'pro'] }],
    },
    paths: {
      anything: '/:slug',
      gemie: '/@:handle',
      gemieDetails: '/@:handle/details',
      agentNew: '/agents/new',
      agent: '/agents/:id',
      plan: '/plans/:tier',
    },
    tabs: [],
  };

  it('tries a fixed first segment, then a prefix and a value, then a bare value', () => {
    installRoutes(table);
    // A static route wins over the bare value that would take it.
    expect(routeOfPath('/settings')).toEqual({ kind: 'settings' });
    expect(routeOfPath('/c/42')).toEqual({ kind: 'c', id: '42' });
    // A literal segment of a path wins over a value in the same place.
    expect(routeOfPath('/agents/new')).toEqual({ kind: 'agentNew' });
    expect(routeOfPath('/agents/7')).toEqual({ kind: 'agent', id: 7 });
    expect(routeOfPath('/agents/seven')).toBeUndefined();
    // `@` is never a static route's: `/@pepe` is the handle, whatever the bare value would say.
    expect(routeOfPath('/@pepe')).toEqual({ kind: 'gemie', handle: 'pepe' });
    expect(routeOfPath('/@pepe/details')).toEqual({ kind: 'gemieDetails', handle: 'pepe' });
    // What no static or prefixed route takes is the bare value's.
    expect(routeOfPath('/whatever')).toEqual({ kind: 'anything', slug: 'whatever' });
    // An enum with raw values takes its raw values only: `/plans/gold` names no case (the bare value is one segment, not two).
    expect(routeOfPath('/plans/pro')).toEqual({ kind: 'plan', tier: 'pro' });
    expect(routeOfPath('/plans/gold')).toBeUndefined();
    // A handle with a dot is a handle, not a file.
    expect(routeOfPath('/@john.doe')).toEqual({ kind: 'gemie', handle: 'john.doe' });
  });

  it('draws the address of each, an Optional last value left off when it is none', () => {
    installRoutes(table);
    expect(routePath({ kind: 'agentNew' })).toBe('/agents/new');
    expect(routePath({ kind: 'agent', id: 7 })).toBe('/agents/7');
    expect(routePath({ kind: 'gemie', handle: 'john.doe' })).toBe('/@john.doe');
    expect(routePath({ kind: 'search', query: 'a b' })).toBe('/search/a%20b');
    expect(routePath({ kind: 'search' })).toBe('/search');
    expect(routeOfPath('/search')).toEqual({ kind: 'search' });
    expect(routeOfPath('/search/cats')).toEqual({ kind: 'search', query: 'cats' });
  });
});

describe('push(href:) and replace(href:)', () => {
  it('opens the route an address names, pushed or in place, and anything else outside the app', async () => {
    const opened: unknown[] = [];
    const open = jest.spyOn(window, 'open').mockImplementation(((...args: unknown[]) => {
      opened.push(args[0]);
      return null;
    }) as never);
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationAddress('/c/42');
      await settle();
      expect(location.pathname).toBe('/c/42');
      expect(shown()).toContain('c:42');
      expect(navigationCanGoBack()).toBe(true);
      navigationAddress('/c/43', true);
      await settle();
      expect(location.pathname).toBe('/c/43');
      navigationBack();
      await traversed(20);
      // Replaced: Back goes to the root, not to /c/42.
      expect(location.pathname).toBe('/');
      navigationAddress('https://mention.org/about');
      navigationAddress('/no/such/route/here');
      expect(opened).toEqual(['https://mention.org/about', 'http://localhost/no/such/route/here']);
      expect(location.pathname).toBe('/');
    } finally {
      dispose();
      open.mockRestore();
    }
  });

  it('keeps the fragment an address is pushed with in the address bar and the tape a reload reads', async () => {
    history.replaceState(null, '', '/');
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationAddress('/c/9#cs=cs_9_secret');
      await settle();
      expect(location.pathname).toBe('/c/9');
      expect(location.hash).toBe('#cs=cs_9_secret');
      expect(shown()).toContain('c:9');
      const tape = JSON.stringify(history.state);
      expect(tape).toContain('/c/9#cs=cs_9_secret');
      // Another screen without one writes no fragment, and Back brings the first one's back.
      navigationAddress('/c/10');
      await settle();
      expect(location.hash).toBe('');
      navigationBack();
      await traversed(20);
      expect(location.pathname).toBe('/c/9');
      expect(location.hash).toBe('#cs=cs_9_secret');
    } finally {
      dispose();
    }
  });
});
