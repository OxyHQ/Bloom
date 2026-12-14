/** @jest-environment jsdom */

// A split web build's screen opened for the first time after a load draws, from its first frame, what it draws the second time: the stack
// waits for the screen's code before it changes screen, never draws it empty and fills it in a moment later (its toolbars and content
// jumping in under the transition: every screen's first visit on mention.org, 2026-12-14).

import { installRoutes, m$title, mount, Text, VStack } from '../index';
import { navigationBack, navigationPush, navigationRoot } from '../navigator';
import { $lazyView, loadRouteViews } from '../route-views';
import { traversed } from './traversal';

/** The app's routes are a union of names (no case holds a value), as a compiled app's plain enum is: the stack hands each screen its name. */
const table = {
  root: 'home',
  paths: { profile: '/profile', stalled: '/stalled' },
  routes: { home: [], profile: [], stalled: [] },
  tabs: [],
};

/** What is in sight in the stack, as markup: a screen kept covered (`hidden`) is not, nor what is said to a screen reader, nor the stack's busy mark. */
const inSight = (): string => {
  const stack = document.querySelector('.bl-navigation-stack');
  if (!stack) return '';
  const copy = stack.cloneNode(true) as Element;
  for (const covered of copy.querySelectorAll('[hidden], .bl-sr-only')) covered.remove();
  copy.removeAttribute('aria-busy');
  // The keys an entry is drawn for differ from one visit to the next; the tree and its classes are what is compared.
  for (const node of [copy, ...copy.querySelectorAll('*')])
    for (const name of node.getAttributeNames())
      if (name !== 'class' && name !== 'hidden') node.removeAttribute(name);
  return copy.innerHTML;
};

/** Every state the stack is seen in between now and `until`'s end: what each change of the document left in sight. */
async function frames(until: () => Promise<void>): Promise<string[]> {
  const seen: string[] = [inSight()];
  const watch = new MutationObserver(() => {
    const now = inSight();
    if (now !== seen[seen.length - 1]) seen.push(now);
  });
  watch.observe(document.body, {
    subtree: true,
    childList: true,
    attributes: true,
    characterData: true,
  });
  try {
    await until();
  } finally {
    const now = inSight();
    if (now !== seen[seen.length - 1]) seen.push(now);
    watch.disconnect();
  }
  return seen;
}

const tick = (ms = 0) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  installRoutes(table as never, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
});

describe("a split route's first navigation", () => {
  it('draws the same tree and classes from its first frame as its second navigation does', async () => {
    let arrive: () => void = () => {};
    const Profile = $lazyView<Record<string, never>>(
      'FirstNavProfile',
      () =>
        new Promise((resolve) => {
          arrive = () =>
            resolve({
              FirstNavProfile: () => m$title(VStack(Text('Ada'), Text('Posts')), 'Profile'),
            });
        }),
    );
    const Home = $lazyView<Record<string, never>>('FirstNavHome', async () => ({
      FirstNavHome: () => m$title(VStack(Text('Feed')), 'Home'),
    }));
    await loadRouteViews({ home: ['FirstNavHome'], profile: ['FirstNavProfile'] });
    const dispose = mount(
      () =>
        navigationRoot([], [], undefined, (route: string) =>
          route === 'profile' ? Profile({}) : Home({}),
        ),
      document.body,
    );
    try {
      await traversed(20);
      const home = inSight();
      expect(home).toContain('Feed');

      // The first navigation: the code of the screen comes a while after the press.
      const first = await frames(async () => {
        navigationPush({ kind: 'profile' });
        await tick(30);
        // The press waits for the screen's code: the screen in front stays, the stack says it is busy.
        expect(inSight()).toBe(home);
        expect(document.querySelector('.bl-navigation-stack')?.getAttribute('aria-busy')).toBe(
          'true',
        );
        arrive();
        await traversed(30);
      });
      navigationBack();
      await traversed(30);
      expect(inSight()).toBe(home);

      // The second navigation: the code is here.
      const second = await frames(async () => {
        navigationPush({ kind: 'profile' });
        await traversed(30);
      });

      const opened = (seen: string[]) => seen.filter((frame) => frame !== home);
      // Each state the first navigation showed past the screen it left is a state of the second: no empty screen, no toolbar coming later.
      expect(opened(first).length).toBeGreaterThan(0);
      for (const frame of opened(first)) expect(opened(second)).toContain(frame);
      expect(opened(first)[0]).toBe(opened(second)[0]);
      expect(first[first.length - 1]).toBe(second[second.length - 1]);
      expect(first[first.length - 1]).toContain('Ada');
      expect(document.querySelector('.bl-navigation-stack')?.hasAttribute('aria-busy')).toBe(false);
    } finally {
      dispose();
    }
  });

  it('opens the screen anyway once its code has stalled past the wait, and draws it in place when it comes', async () => {
    jest.useFakeTimers({ doNotFake: ['queueMicrotask', 'nextTick'] });
    try {
      let arrive: () => void = () => {};
      const Stalled = $lazyView<Record<string, never>>(
        'FirstNavStalled',
        () =>
          new Promise((resolve) => {
            arrive = () => resolve({ FirstNavStalled: () => Text('Late') });
          }),
      );
      const Home = $lazyView<Record<string, never>>('FirstNavStalledHome', async () => ({
        FirstNavStalledHome: () => Text('Feed'),
      }));
      await loadRouteViews({ home: ['FirstNavStalledHome'], stalled: ['FirstNavStalled'] });
      const dispose = mount(
        () =>
          navigationRoot([], [], undefined, (route: string) =>
            route === 'stalled' ? Stalled({}) : Home({}),
          ),
        document.body,
      );
      try {
        await jest.advanceTimersByTimeAsync(50);
        navigationPush({ kind: 'stalled' });
        await jest.advanceTimersByTimeAsync(1000);
        expect(inSight()).toContain('Feed');
        await jest.advanceTimersByTimeAsync(4000);
        expect(inSight()).not.toContain('Feed');
        arrive();
        await jest.advanceTimersByTimeAsync(50);
        expect(inSight()).toContain('Late');
      } finally {
        dispose();
      }
    } finally {
      jest.useRealTimers();
    }
  });

  it('draws only the latest of two changes of screen asked for while the first waits for its code', async () => {
    let arrive: () => void = () => {};
    const Profile = $lazyView<Record<string, never>>(
      'FirstNavLatestProfile',
      () =>
        new Promise((resolve) => {
          arrive = () => resolve({ FirstNavLatestProfile: () => Text('Ada') });
        }),
    );
    const Other = $lazyView<Record<string, never>>('FirstNavLatestOther', async () => ({
      FirstNavLatestOther: () => Text('Other'),
    }));
    const Home = $lazyView<Record<string, never>>('FirstNavLatestHome', async () => ({
      FirstNavLatestHome: () => Text('Feed'),
    }));
    await loadRouteViews({
      home: ['FirstNavLatestHome'],
      profile: ['FirstNavLatestProfile'],
      stalled: ['FirstNavLatestOther'],
    });
    await Other.preload();
    const dispose = mount(
      () =>
        navigationRoot([], [], undefined, (route: string) =>
          route === 'profile' ? Profile({}) : route === 'stalled' ? Other({}) : Home({}),
        ),
      document.body,
    );
    try {
      await traversed(20);
      navigationPush({ kind: 'profile' });
      await tick(10);
      navigationPush({ kind: 'stalled' });
      await traversed(20);
      expect(inSight()).toContain('Other');
      arrive();
      await traversed(30);
      // The first change, whose code came last, is not drawn over the second.
      expect(inSight()).toContain('Other');
      expect(inSight()).not.toContain('Ada');
    } finally {
      dispose();
    }
  });
});
