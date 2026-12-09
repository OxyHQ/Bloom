/** @jest-environment jsdom */

// A screen's tabs as routes (`@tab`, file routes' `_tabs.bloom`): the stack moving between two tabs of one screen keeps the screen drawn and draws only
// its `TabContent` again, while the address, the history and Back are each tab's.

import { installRoutes, mount, Text, VStack } from '../index';
import {
  navigationAddress,
  navigationBack,
  navigationPush,
  navigationRoot,
  navigationTabContent,
} from '../navigator';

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

const settle = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));
const shown = () => document.querySelector('.bl-navigation-stack')?.textContent ?? '';

beforeEach(() => {
  installRoutes(table as never, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  built = {};
});

describe('tabs of one screen', () => {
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

      navigationPush({ kind: 'replies', username: 'ada' });
      await settle();
      expect(location.pathname).toBe('/@ada/replies');
      expect(document.querySelector('.chrome')).toBe(chrome);

      // Back is the tab before, on the same screen.
      navigationBack();
      await settle(30);
      expect(location.pathname).toBe('/@ada/media');
      expect(shown()).toContain('tab:media');
      expect(document.querySelector('.chrome')).toBe(chrome);
      expect(built.chrome).toBe(1);
      expect(built.media).toBe(2);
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
      expect(document.querySelector('.chrome')?.textContent).toBe('chrome:bob');
      expect(document.querySelector('.chrome')).not.toBe(ada);
      expect(built.chrome).toBe(2);

      navigationAddress('/p/1');
      await settle();
      expect(shown()).toContain('post:1');
      navigationBack();
      await settle(30);
      // Back from a post: the profile is drawn again, on the tab it was left on.
      expect(location.pathname).toBe('/@bob');
      expect(shown()).toContain('chrome:bob');
      expect(shown()).toContain('tab:posts');
      expect(built.chrome).toBe(3);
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
