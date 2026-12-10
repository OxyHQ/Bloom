/** @jest-environment jsdom */
// A stack keeps the screens under the one in front, as a native stack does (`navigator.ts`): Back shows the screen that was covered as it was left (the same nodes, no
// task run again, nothing read again), a screen that left the stack goes with what it drew, and each tab of a tab bar keeps its page.

import { $screenFocus, $task, installRoutes, mount, m$title, Text, VStack } from '../index';
import {
  keepAlive,
  navigationBack,
  navigationPush,
  navigationReplace,
  navigationRoot,
} from '../navigator';
import { pageFlag } from '../marks';
import { traversed } from './traversal';

const table = {
  root: 'home',
  routes: { home: [], c: [{ label: 'id', type: 'String' }], search: [] },
  tabs: [
    { case: 'home', title: 'Home', icon: 'home' },
    { case: 'search', title: 'Search', icon: 'search' },
  ],
};
const tabs = [
  { route: { kind: 'home' }, title: 'Home', icon: 'home' },
  { route: { kind: 'search' }, title: 'Search', icon: 'search' },
];

const settle = (ms = 0) => traversed(ms);
/** The app has a press once the control's mark of it is painted (`choice.ts`): a frame, or the wait a page without frames gets. */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));
/** How many times each screen was built, its `.task` ran and its `.onScreenFocus` came and went, by its route. */
let built: Record<string, number>;
let tasks: Record<string, number>;
let focus: string[];

const screen = (route: { kind: string; id?: string }) => {
  const name = `${route.kind}:${route.id ?? ''}`;
  built[name] = (built[name] ?? 0) + 1;
  $task(async () => {
    tasks[name] = (tasks[name] ?? 0) + 1;
  });
  $screenFocus(() => {
    focus.push(`+${name}`);
    return () => focus.push(`-${name}`);
  });
  const view = VStack(Text(name));
  view.classList.add('screen');
  view.dataset.name = name;
  return m$title(view, route.kind);
};

/** The screen in sight, and every screen the page holds. */
const front = () =>
  document.querySelector<HTMLElement>('.bl-navigation-screen:not([hidden]) .screen');
const all = () => [...document.querySelectorAll<HTMLElement>('.screen')].map((s) => s.dataset.name);

beforeEach(() => {
  installRoutes(table as never, { home: ['M1 1'], search: ['M2 2'] });
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  built = {};
  tasks = {};
  focus = [];
});

describe('a screen covered by a push', () => {
  it('is kept as it was, out of sight, and Back shows the same nodes with no task run again', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      const home = front();
      expect(home?.dataset.name).toBe('home:');
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      expect(front()?.dataset.name).toBe('c:1');
      // Home is still in the page, covered: out of the layout, the accessibility tree and the focus order.
      expect(home?.isConnected).toBe(true);
      const covered = home?.closest('.bl-navigation-screen') as HTMLElement;
      expect(covered.hidden).toBe(true);
      expect(covered.style.display).toBe('none');
      expect(covered.hasAttribute('inert')).toBe(true);

      navigationBack();
      await settle(20);
      expect(front()).toBe(home);
      expect(covered.hidden).toBe(false);
      expect(covered.hasAttribute('inert')).toBe(false);
      expect(built['home:']).toBe(1);
      expect(tasks['home:']).toBe(1);
      // The screen Back took away is gone with what it drew.
      expect(all()).toEqual(['home:']);
    } finally {
      dispose();
    }
  });

  it('loses the screen focus while it is covered, and has it again in front (`.onScreenFocus`)', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      navigationBack();
      await settle(20);
      expect(focus).toEqual(['+home:', '-home:', '+c:1', '-c:1', '+home:']);
    } finally {
      dispose();
    }
  });

  it('keeps every screen of a deeper stack, and a replace with another case does not keep the screen it replaces', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      navigationPush({ kind: 'c', id: '2' });
      await settle();
      expect(all()).toEqual(['home:', 'c:1', 'c:2']);
      navigationReplace({ kind: 'search' });
      await settle();
      expect(all()).toEqual(['home:', 'c:1', 'search:']);
      navigationBack();
      await settle(20);
      expect(front()?.dataset.name).toBe('c:1');
      expect(built['c:1']).toBe(1);
      expect(all()).toEqual(['home:', 'c:1']);
    } finally {
      dispose();
    }
  });

  it('pauses what plays in it', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      const video = document.createElement('video');
      let paused = false;
      Object.defineProperty(video, 'paused', { get: () => paused });
      video.pause = () => {
        paused = true;
      };
      front()?.appendChild(video);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      expect(paused).toBe(true);
    } finally {
      dispose();
    }
  });

  it('asks nothing of the page while it is covered (a page flag)', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      pageFlag('bl-test-flag', front()!, true);
      expect(document.documentElement.classList.contains('bl-test-flag')).toBe(true);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      expect(document.documentElement.classList.contains('bl-test-flag')).toBe(false);
      navigationBack();
      await settle(20);
      expect(document.documentElement.classList.contains('bl-test-flag')).toBe(true);
    } finally {
      dispose();
    }
  });

  it('ends every screen it keeps when the stack goes', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    await settle();
    navigationPush({ kind: 'c', id: '1' });
    await settle();
    dispose();
    expect(focus[focus.length - 1]).toBe('-c:1');
    expect(focus.filter((f) => f === '-home:')).toHaveLength(1);
  });
});

describe('the pages of a tab bar', () => {
  it('are kept for each tab, as a tab navigator keeps them: a tab chosen again shows its page as it was left', async () => {
    const dispose = mount(() => navigationRoot(tabs, [], undefined, screen), document.body);
    const tab = (n: number) => document.querySelectorAll<HTMLElement>('.bl-bottom-tab')[n]!;
    try {
      await settle();
      const home = front();
      tab(1).click();
      await painted();
      expect(front()?.dataset.name).toBe('search:');
      expect(home?.isConnected).toBe(true);
      tab(0).click();
      await painted();
      expect(front()).toBe(home);
      expect(built['home:']).toBe(1);
      expect(tasks['home:']).toBe(1);
      expect(built['search:']).toBe(1);
    } finally {
      dispose();
    }
  });
});

describe('keepAlive, the primitive', () => {
  it('keeps a child alive while another is shown, and gives back a node the other took while it was covered', async () => {
    const parent = document.createElement('div');
    document.body.appendChild(parent);
    // A view built once outside both children and handed to each (a profile's summary at the head of each tab's list).
    const summary = document.createElement('p');
    let builds = 0;
    const child = (name: string) => () => {
      builds += 1;
      const head = document.createElement('header');
      head.appendChild(summary);
      const rows = Text(`rows:${name}`);
      return VStack(head, rows);
    };
    const focusIn: string[] = [];
    const a = keepAlive(parent, 'page', null, () => {
      $screenFocus(() => {
        focusIn.push('+a');
        return () => focusIn.push('-a');
      });
      return child('a')();
    });
    await settle();
    const headA = a.box.querySelector('header');
    expect(headA?.firstChild).toBe(summary);
    a.cover();
    const b = keepAlive(parent, 'page', null, child('b'));
    await settle();
    // B took the summary; A is covered, out of sight.
    expect(b.box.contains(summary)).toBe(true);
    expect(a.box.hidden).toBe(true);
    expect(a.active()).toBe(false);
    b.cover();
    a.uncover();
    await settle();
    // A is as it was: the same header, the summary back in it, nothing built again.
    expect(a.box.querySelector('header')).toBe(headA);
    expect(headA?.firstChild).toBe(summary);
    expect(builds).toBe(2);
    expect(focusIn).toEqual(['+a', '-a', '+a']);
    a.dispose();
    b.dispose();
    expect(parent.children).toHaveLength(0);
  });
});
