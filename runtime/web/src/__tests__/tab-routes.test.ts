/** @jest-environment jsdom */

// A screen's tabs as routes (`@tab`, file routes' `_tabs.bloom`): the stack moving between two tabs of one screen keeps the screen drawn and draws only
// its `TabContent` again, while the address, the history and Back are each tab's.

import { $env, $provide } from '../environment';
import { installRoutes, m$frame, mount, Text, VStack, ZStack } from '../index';
import { $r, $signal } from '../reactive';
import {
  navigationAddress,
  navigationBack,
  navigationPush,
  navigationRoot,
  navigationTabContent,
} from '../navigator';
import { traversed } from './traversal';

/** The text of what is in sight: a screen the stack keeps covered (`hidden`) is not. */
const inSight = (node: Element | null | undefined): string => {
  if (!node) return '';
  const copy = node.cloneNode(true) as Element;
  for (const covered of copy.querySelectorAll('[hidden]')) covered.remove();
  return copy.textContent ?? '';
};

const table = {
  root: 'home',
  paths: {
    posts: '/@:username',
    media: '/@:username/media',
    replies: '/@:username/replies',
    post: '/p/:id',
  },
  tabOf: { posts: '/@:username', media: '/@:username', replies: '/@:username' },
  routes: {
    home: [],
    posts: [{ label: 'username', type: 'String' }],
    media: [{ label: 'username', type: 'String' }],
    replies: [{ label: 'username', type: 'String' }],
    post: [{ label: 'id', type: 'String' }],
  },
  tabs: [],
};

type Route = { kind: string; username?: string; id?: string };

/** How many times each part was built: the profile's chrome, and each tab's content. */
let built: Record<string, number>;

const tab = (route: Route) => {
  built[route.kind] = (built[route.kind] ?? 0) + 1;
  const node = Text(`tab:${route.kind}`);
  node.classList.add('tab');
  return node;
};

// The generated `RouteScreen`: the tabs of one screen share an arm, which draws the chrome around `TabContent`.
const screen = (route: Route) => {
  if (route.kind === 'posts' || route.kind === 'media' || route.kind === 'replies') {
    built.chrome = (built.chrome ?? 0) + 1;
    const chrome = Text(`chrome:${route.username}`);
    chrome.classList.add('chrome');
    return VStack(chrome, navigationTabContent(route, tab));
  }
  return VStack(Text(`${route.kind}:${route.id ?? ''}`));
};

// A Back on the page's stack lands in a later task, with its `popstate`: wait for it, not for a fixed time.
const settle = (ms = 0) => traversed(ms);
const shown = () => inSight(document.querySelector('.bl-navigation-stack'));

beforeEach(() => {
  installRoutes(table as never, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  built = {};
});

describe('tabs of one screen', () => {
  it('binds a panel in a real route to the viewport and releases it while covered', async () => {
    const root = document.createElement('div');
    root.id = 'root';
    document.body.append(root);
    const dispose = mount(
      () =>
        navigationRoot([], [], undefined, (r: Route) =>
          r.kind === 'home'
            ? m$frame(VStack(Text('panels')), { maxHeight: 'full' })
            : Text('reader'),
        ),
      root,
    );
    try {
      await settle();
      expect(root.classList.contains('bl-root-fill')).toBe(true);
      navigationPush({ kind: 'post', id: '42' });
      await settle();
      expect(root.classList.contains('bl-root-fill')).toBe(false);
      navigationBack();
      await settle(30);
      expect(root.classList.contains('bl-root-fill')).toBe(true);
    } finally {
      dispose();
      root.remove();
    }
  });

  it('returns keyboard focus to the opener on Back without taking it from a shared tab strip', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationAddress('/@ada');
      await settle();
      const opener = document.querySelector<HTMLElement>('.tab')!;
      const strip = document.querySelector<HTMLElement>('.chrome')!;
      opener.tabIndex = strip.tabIndex = 0;
      opener.focus();
      navigationPush({ kind: 'media', username: 'ada' });
      await settle();
      const detail = document.querySelector<HTMLElement>('.bl-tab-page:not([hidden]) .tab')!;
      detail.tabIndex = 0;
      detail.focus();
      navigationBack();
      await settle(30);
      expect(document.activeElement).toBe(opener);
      strip.focus();
      navigationPush({ kind: 'media', username: 'ada' });
      await settle();
      expect(document.activeElement).toBe(strip);
      navigationBack();
      await settle(30);
      expect(document.activeElement).toBe(strip);
    } finally {
      dispose();
    }
  });

  it('keeps the screen while the tab changes, and the address and Back are each tab', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationAddress('/@ada');
      await settle();
      expect(location.pathname).toBe('/@ada');
      const chrome = document.querySelector('.chrome');
      expect(chrome?.textContent).toBe('chrome:ada');
      expect(shown()).toContain('tab:posts');

      navigationAddress('/@ada/media');
      await settle();
      expect(location.pathname).toBe('/@ada/media');
      expect(shown()).toContain('tab:media');
      expect(shown()).not.toContain('tab:posts');
      // The same chrome, the same node: the screen was not drawn again.
      expect(document.querySelector('.chrome')).toBe(chrome);
      expect(built.chrome).toBe(1);

      const media = [...document.querySelectorAll('.bl-tab-page')].find((page) =>
        page.textContent?.includes('tab:media'),
      );
      navigationPush({ kind: 'replies', username: 'ada' });
      await settle();
      expect(location.pathname).toBe('/@ada/replies');
      expect(document.querySelector('.chrome')).toBe(chrome);
      // The tab left is kept out of sight, not drawn away.
      expect(media?.isConnected).toBe(true);
      expect(media?.hasAttribute('hidden')).toBe(true);

      // Back is the tab before, on the same screen: the page that tab drew, as it was left, not drawn again.
      navigationBack();
      await settle(30);
      expect(location.pathname).toBe('/@ada/media');
      expect(shown()).toContain('tab:media');
      expect(shown()).not.toContain('tab:replies');
      expect(document.querySelector('.chrome')).toBe(chrome);
      expect(media?.hasAttribute('hidden')).toBe(false);
      expect(built.chrome).toBe(1);
      expect(built.media).toBe(1);
    } finally {
      dispose();
    }
  });

  it('keeps its tabs when the screen draws it again with the route in front (a route handed to the screen live)', async () => {
    // The screen reads the route it was given where it draws `TabContent`, as a generated screen reads its live route: each move draws it again.
    const [live, setLive] = $signal<Route>({ kind: 'posts', username: 'ada' });
    const liveScreen = (route: Route) => {
      if (route.kind === 'posts' || route.kind === 'media' || route.kind === 'replies')
        return VStack(
          Text('chrome'),
          $r(() => navigationTabContent(live(), tab)),
        );
      return VStack(Text(route.kind));
    };
    const dispose = mount(() => navigationRoot([], [], undefined, liveScreen), document.body);
    try {
      await settle();
      navigationAddress('/@ada');
      await settle();
      const posts = document.querySelector('.bl-tab-page');
      navigationAddress('/@ada/media');
      setLive({ kind: 'media', username: 'ada' });
      await settle();
      expect(shown()).toContain('tab:media');
      navigationAddress('/@ada');
      setLive({ kind: 'posts', username: 'ada' });
      await settle();
      expect(shown()).toContain('tab:posts');
      expect(document.querySelector('.bl-tab-page')).toBe(posts);
      expect(document.querySelectorAll('.bl-tab-content')).toHaveLength(1);
      expect(built.posts).toBe(1);
      expect(built.media).toBe(1);
    } finally {
      dispose();
    }
  });

  it("draws the screen again for another account's tabs, and for a screen that is no tab", async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationAddress('/@ada/media');
      await settle();
      const ada = document.querySelector('.chrome');
      navigationAddress('/@bob');
      await settle();
      const bob = document.querySelector('.bl-navigation-screen:not([hidden]) .chrome');
      expect(bob?.textContent).toBe('chrome:bob');
      expect(bob).not.toBe(ada);
      expect(built.chrome).toBe(2);

      navigationAddress('/p/1');
      await settle();
      expect(shown()).toContain('post:1');
      navigationBack();
      await settle(30);
      // Back from a post: the profile the stack kept under it, on the tab it was left on, not drawn again.
      expect(location.pathname).toBe('/@bob');
      expect(shown()).toContain('chrome:bob');
      expect(shown()).toContain('tab:posts');
      expect(document.querySelector('.bl-navigation-screen:not([hidden]) .chrome')).toBe(bob);
      expect(built.chrome).toBe(2);
    } finally {
      dispose();
    }
  });

  it('opens a link to a tab on that tab, inside its screen', async () => {
    history.replaceState(null, '', '/@ada/replies');
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      expect(shown()).toContain('chrome:ada');
      expect(shown()).toContain('tab:replies');
      expect(built.chrome).toBe(1);
    } finally {
      dispose();
    }
  });
});

describe('the width of a tab', () => {
  it('is the screen column: a tab that fills the width widens the stacks around its box', async () => {
    // A profile's tab while the account loads: a skeleton as wide as it is offered, in the ZStack the screen draws its tabs in.
    const wide = (route: Route) => {
      if (route.kind === 'posts' || route.kind === 'media') {
        return ZStack(
          navigationTabContent(route, () => {
            const page = ZStack(VStack(Text('skeleton')));
            const skeleton = page.firstElementChild as HTMLElement;
            skeleton.classList.add('bl-fill-w');
            page.classList.add('bl-wide', 'page');
            return page;
          }),
        );
      }
      return VStack(Text(route.kind));
    };
    const dispose = mount(() => navigationRoot([], [], undefined, wide), document.body);
    try {
      await settle();
      navigationAddress('/@ada');
      await settle();
      const box = document.querySelector<HTMLElement>('.bl-tab-content');
      // The box is a Group's (`display: contents`), which the width passes through to the ZStack around it.
      expect(box?.classList.contains('bl-group-contents')).toBe(true);
      expect(box?.classList.contains('bl-wide')).toBe(true);
      expect(box?.parentElement?.classList.contains('bl-wide')).toBe(true);
      expect(box?.querySelector('.page')).not.toBeNull();
    } finally {
      dispose();
    }
  });
});

describe('what moves', () => {
  it('switches at once with nothing moving (the head every tab shares never flickers), and gives the shared views back to a kept tab', async () => {
    const moved: Element[] = [];
    const animate = jest.fn(function (this: Element) {
      moved.push(this);
      return { cancel() {}, finish() {} } as unknown as Animation;
    });
    (HTMLElement.prototype as unknown as { animate: unknown }).animate = animate;
    // The screen's summary, built once and handed to each tab, which draws it at the head of its own list.
    let summary: HTMLElement | undefined;
    const shared = (route: Route) => {
      if (route.kind === 'posts' || route.kind === 'media') {
        summary = summary ?? Text(`summary:${route.username}`);
        return VStack(
          navigationTabContent(route, (tab: Route) => {
            const head = VStack(summary as HTMLElement);
            head.classList.add('head');
            const rows = Text(`rows:${tab.kind}`);
            rows.classList.add('rows');
            return VStack(head, rows);
          }),
        );
      }
      return VStack(Text(route.kind));
    };
    const dispose = mount(() => navigationRoot([], [], undefined, shared), document.body);
    const rows = () => document.querySelector('.bl-tab-page:not([hidden]) .rows');
    const head = () => document.querySelector('.bl-tab-page:not([hidden]) .head');
    try {
      await settle();
      navigationAddress('/@ada');
      await settle();
      const first = summary;
      // The first move: the tab before leaves and the next one is in its place, nothing fading or sliding (no part of the page animates).
      navigationAddress('/@ada/media');
      await settle(5);
      expect(summary).toBe(first);
      expect(rows()?.textContent).toBe('rows:media');
      expect(moved).toEqual([]);
      expect(head()?.contains(summary as HTMLElement)).toBe(true);

      // Back to the tab kept: it is in place at once (the tab leaving is covered), the summary back in its head, nothing animated.
      moved.length = 0;
      const leaving = rows();
      navigationBack();
      // The browser's Back comes back as its `popstate`.
      await settle(20);
      expect(moved).not.toContain(leaving);
      expect(leaving?.closest('.bl-tab-page')?.hasAttribute('hidden')).toBe(true);
      expect(rows()?.textContent).toBe('rows:posts');
      expect(head()?.firstElementChild).toBe(summary);
      expect(moved).toEqual([]);
    } finally {
      dispose();
      delete (HTMLElement.prototype as unknown as { animate?: unknown }).animate;
    }
  });
});

describe('a value the environment holds', () => {
  it('is computed once for every reader, and again when what it reads changes', async () => {
    const key = { name: 'chrome', defaultValue: undefined } as never;
    const [name, setName] = $signal('ada');
    let built = 0;
    const reads: unknown[] = [];
    const dispose = mount(
      () =>
        VStack(
          ...$provide(
            [
              [
                key,
                $r(() => {
                  built += 1;
                  return { head: Text(`head:${name()}`) };
                }),
              ],
            ],
            () => {
              const chrome = $env(key) as () => { head: HTMLElement };
              reads.push(chrome().head, chrome().head);
              return [Text('x')] as const;
            },
          ),
        ),
      document.body,
    );
    try {
      await settle();
      expect(reads[0]).toBe(reads[1]);
      expect(built).toBe(1);
      setName('bob');
      await settle();
      expect(built).toBe(2);
    } finally {
      dispose();
    }
  });
});
