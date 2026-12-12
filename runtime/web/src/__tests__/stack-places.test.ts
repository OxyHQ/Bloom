/** @jest-environment jsdom */
// The places of a stack (its root, each tab's page and its `destinations:`) are kept once shown, as a tab navigator keeps its tabs (`navigator.ts`): an app's own
// sidebar or bar pushes a place again from anywhere (Home pressed from Explore) and the place is the screen it already is, from the first frame: the same nodes, no
// screen built again, no `.task` run again (no skeleton, nothing read again), the document where it was left. The browser's Back still returns to where the press
// was made. A press on the tab in front scrolls its page to the top, and at the top is the screen's reselect.

import { $screenFocus, $task, installRoutes, m$title, mount, Text, VStack } from '../index';
import { navigationPush, navigationReplace, navigationRoot } from '../navigator';
import { resetScrollPlaces } from '../scroll-restoration';
import { traversed } from './traversal';

const table = {
  root: 'home',
  routes: {
    home: [],
    explore: [],
    clips: [{ label: 'postId', type: 'String?' }],
    post: [{ label: 'id', type: 'String' }],
    profile: [{ label: 'username', type: 'String' }],
  },
  tabs: [],
};

const settle = (ms = 0) => traversed(ms);
const frame = () => new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
const frames = async (count: number) => {
  for (let i = 0; i < count; i++) await frame();
};
/** The app has a press once the control's mark of it is painted (`choice.ts`): a frame, or the wait a page without frames gets. */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));

let built: Record<string, number>;
let tasks: Record<string, number>;
let focus: string[];

const nameOf = (route: { kind: string; id?: string; postId?: string; username?: string }) =>
  `${route.kind}:${route.id ?? route.postId ?? route.username ?? ''}`;

/** A screen that counts its builds, its `.task` runs (what reads its data, and shows a skeleton until it has) and its `.onScreenFocus`. */
const screen = (route: { kind: string; id?: string; postId?: string; username?: string }) => {
  const name = route.kind;
  built[name] = (built[name] ?? 0) + 1;
  $task(async () => {
    tasks[name] = (tasks[name] ?? 0) + 1;
  });
  $screenFocus(() => {
    focus.push(`+${name}`);
    return () => focus.push(`-${name}`);
  });
  const view = VStack(Text(nameOf(route)));
  view.classList.add('screen');
  view.dataset.name = name;
  return m$title(view, route.kind);
};

const front = () =>
  document.querySelector<HTMLElement>('.bl-navigation-screen:not([hidden]) .screen');
const all = () => [...document.querySelectorAll<HTMLElement>('.screen')].map((s) => s.dataset.name);

/** The document scrolls like a browser's: `scrollTop` clamped to `max`, `scrollTo` applying a place. */
function documentScrolls(max: number): HTMLElement {
  const page = document.documentElement;
  Object.defineProperty(document, 'scrollingElement', { configurable: true, value: page });
  let top = 0;
  Object.defineProperty(page, 'scrollTop', {
    configurable: true,
    get: () => top,
    set: (value: number) => {
      top = Math.max(0, Math.min(value, max));
    },
  });
  page.scrollTo = ((place: ScrollToOptions) => {
    if (place.top !== undefined) page.scrollTop = place.top;
  }) as typeof page.scrollTo;
  return page;
}

beforeEach(() => {
  installRoutes(table as never, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  resetScrollPlaces();
  built = {};
  tasks = {};
  focus = [];
});

describe('the root pushed again (Home pressed in the sidebar from Explore)', () => {
  it('is the same screen from the first frame: no screen built, no task run again, the document where it was left', async () => {
    const page = documentScrolls(9000);
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      await frames(2);
      const home = front();
      page.scrollTop = 1800;
      navigationPush({ kind: 'explore' });
      await settle();
      expect(front()?.dataset.name).toBe('explore');
      await frames(2);
      expect(page.scrollTop).toBe(0);
      navigationPush({ kind: 'home' });
      await settle();
      // The kept Home, never a new one with its skeleton.
      expect(front()).toBe(home);
      expect(built.home).toBe(1);
      expect(tasks.home).toBe(1);
      // Where it was left, before the page is painted.
      expect(page.scrollTop).toBe(1800);
      expect(location.pathname).toBe('/');
      // Explore is still held under it: the browser's Back returns to where the press was made.
      expect(all()).toEqual(['home', 'explore']);
      history.back();
      await settle(20);
      expect(front()?.dataset.name).toBe('explore');
      expect(built.explore).toBe(1);
      // And Back again is the same Home, still where it was.
      history.back();
      await settle(20);
      expect(front()).toBe(home);
      await frames(2);
      expect(page.scrollTop).toBe(1800);
      expect(built.home).toBe(1);
    } finally {
      dispose();
    }
  });

  it('is in front again for `.onScreenFocus`, where a screen asks whether what it shows is stale', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationPush({ kind: 'explore' });
      await settle();
      navigationPush({ kind: 'home' });
      await settle();
      // Home lost the focus when Explore covered it and has it again: twice in front, once covered.
      expect(focus.filter((f) => f === '+home')).toHaveLength(2);
      expect(focus.filter((f) => f === '-home')).toHaveLength(1);
      expect(focus.filter((f) => f === '-explore')).toHaveLength(1);
      expect(tasks.home).toBe(1);
    } finally {
      dispose();
    }
  });
});

describe('a destination (`NavigationStack(destinations:)`)', () => {
  const destinations = [{ kind: 'explore' }, { kind: 'clips' }];

  it('is kept once shown: pushed again from another place, it is the screen it was', async () => {
    const dispose = mount(
      () => navigationRoot([], [], undefined, screen, destinations),
      document.body,
    );
    try {
      await settle();
      navigationPush({ kind: 'explore' });
      await settle();
      const explore = front();
      navigationPush({ kind: 'home' });
      await settle();
      navigationPush({ kind: 'explore' });
      await settle();
      expect(front()).toBe(explore);
      expect(built.explore).toBe(1);
      expect(tasks.explore).toBe(1);
    } finally {
      dispose();
    }
  });

  it('stays kept after Back took it away, and comes back as it was', async () => {
    const dispose = mount(
      () => navigationRoot([], [], undefined, screen, destinations),
      document.body,
    );
    try {
      await settle();
      navigationPush({ kind: 'explore' });
      await settle();
      const explore = front();
      history.back();
      await settle(20);
      expect(front()?.dataset.name).toBe('home');
      navigationPush({ kind: 'explore' });
      await settle();
      expect(front()).toBe(explore);
      expect(built.explore).toBe(1);
    } finally {
      dispose();
    }
  });

  it('comes back at the address it was left at (Clips at the reel in front), and pushed while in front there it goes nowhere', async () => {
    const dispose = mount(
      () => navigationRoot([], [], undefined, screen, destinations),
      document.body,
    );
    try {
      await settle();
      navigationPush({ kind: 'clips' });
      await settle();
      const clips = front();
      // The reel follows the clip in front in place (the same entry, the same screen).
      navigationReplace({ kind: 'clips', postId: 'p7' });
      await settle();
      expect(front()).toBe(clips);
      expect(location.pathname).toBe('/clips/p7');
      navigationPush({ kind: 'home' });
      await settle();
      navigationPush({ kind: 'clips' });
      await settle();
      expect(front()).toBe(clips);
      expect(location.pathname).toBe('/clips/p7');
      const length = history.length;
      navigationPush({ kind: 'clips' });
      expect(history.length).toBe(length);
      expect(built.clips).toBe(1);
    } finally {
      dispose();
    }
  });

  it('is not every route of its case: a post is a screen of its own each time', async () => {
    const dispose = mount(
      () => navigationRoot([], [], undefined, screen, destinations),
      document.body,
    );
    try {
      await settle();
      navigationPush({ kind: 'post', id: '1' });
      await settle();
      navigationPush({ kind: 'home' });
      await settle();
      navigationPush({ kind: 'post', id: '1' });
      await settle();
      expect(built.post).toBe(2);
    } finally {
      dispose();
    }
  });
});

describe('the tab bar of a stack', () => {
  const tabs = [
    {
      route: { kind: 'home' },
      title: 'Home',
      icon: 'home',
      reselect: () => reselected.push('home'),
    },
    { route: { kind: 'explore' }, title: 'Explore', icon: 'explore' },
    { route: { kind: 'profile', username: 'me' }, title: 'Profile', icon: 'profile' },
  ];
  let reselected: string[];
  beforeEach(() => {
    reselected = [];
  });
  const tab = (n: number) => document.querySelectorAll<HTMLElement>('.bl-bottom-tab')[n]!;

  it('switches Home → Explore → Home with Home as it was left: the same nodes, no task, the same scroll offset', async () => {
    const page = documentScrolls(9000);
    const dispose = mount(() => navigationRoot(tabs, [], undefined, screen), document.body);
    try {
      await settle();
      await frames(2);
      const home = front();
      page.scrollTop = 2400;
      tab(1).click();
      await painted();
      expect(front()?.dataset.name).toBe('explore');
      tab(0).click();
      await painted();
      expect(front()).toBe(home);
      expect(built.home).toBe(1);
      expect(tasks.home).toBe(1);
      await frames(2);
      expect(page.scrollTop).toBe(2400);
    } finally {
      dispose();
    }
  });

  it('takes a press on the tab in front to its top when it is scrolled down, and to the screen’s reselect at the top', async () => {
    const page = documentScrolls(9000);
    const dispose = mount(() => navigationRoot(tabs, [], undefined, screen), document.body);
    try {
      await settle();
      await frames(2);
      page.scrollTop = 1200;
      tab(0).click();
      await painted();
      expect(page.scrollTop).toBe(0);
      expect(reselected).toEqual([]);
      tab(0).click();
      await painted();
      expect(reselected).toEqual(['home']);
      expect(built.home).toBe(1);
    } finally {
      dispose();
    }
  });

  it('pops to the tab’s page when its tab is pressed over a screen pushed on it', async () => {
    const dispose = mount(() => navigationRoot(tabs, [], undefined, screen), document.body);
    try {
      await settle();
      const home = front();
      navigationPush({ kind: 'post', id: '1' });
      await settle();
      expect(front()?.dataset.name).toBe('post');
      tab(0).click();
      await painted();
      expect(front()).toBe(home);
      expect(reselected).toEqual([]);
      expect(all()).toEqual(['home']);
    } finally {
      dispose();
    }
  });

  it('keeps the reader’s own profile tab apart from another person’s profile pushed over a page', async () => {
    const dispose = mount(() => navigationRoot(tabs, [], undefined, screen), document.body);
    try {
      await settle();
      tab(2).click();
      await painted();
      const mine = front();
      expect(mine?.textContent).toBe('profile:me');
      tab(0).click();
      await painted();
      navigationPush({ kind: 'profile', username: 'bob' });
      await settle();
      expect(front()?.textContent).toBe('profile:bob');
      expect(front()).not.toBe(mine);
      expect(mine?.textContent).toBe('profile:me');
    } finally {
      dispose();
    }
  });
});
