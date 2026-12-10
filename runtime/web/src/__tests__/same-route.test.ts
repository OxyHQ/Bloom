/** @jest-environment jsdom */
// Another address of the route in front (`navigator.ts`, `docs/panel-navigation.md`): a replace with the same case keeps the screen and changes its values in
// place (Clips following the reel in front); a push of a `@reuse` case is a new entry drawn by the same screen (Watch's next video), Back gives the values
// before back; any other case is a screen of its own, kept under the one pushed over it.

import { $r, $task, installRoutes, mount, m$title, Text, VStack } from '../index';
import { navigationBack, navigationPush, navigationReplace, navigationRoot } from '../navigator';
import { traversed } from './traversal';

const table = {
  root: 'home',
  routes: {
    home: [],
    clip: [{ label: 'postId', type: 'String?' }],
    watch: [{ label: 'id', type: 'String' }],
    p: [{ label: 'id', type: 'String' }],
  },
  paths: { clip: '/clips/:postId', watch: '/watch/:id' },
  reuses: ['watch'],
  tabs: [],
};

const settle = (ms = 0) => traversed(ms);
let built: Record<string, number>;
/** The values each screen's `.task(id:)` loaded, in order. */
let loads: string[];

/** A screen as the compiler draws one: it reads its route's values where it uses them, and loads by its id (`.task(id:)`). */
const screen = (route: { kind: string; [label: string]: unknown }) => {
  built[route.kind] = (built[route.kind] ?? 0) + 1;
  const value = () => String(route.id ?? route.postId ?? '');
  const view = VStack(Text($r(() => `${route.kind}:${value()}`)));
  $task(
    async () => {
      loads.push(`${route.kind}:${value()}`);
    },
    () => [value()],
  );
  view.classList.add('screen');
  return m$title(view, route.kind);
};

const front = () =>
  document.querySelector<HTMLElement>('.bl-navigation-screen:not([hidden]) .screen');
const screens = () => document.querySelectorAll('.bl-navigation-screen').length;

beforeEach(() => {
  installRoutes(table as never);
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  built = {};
  loads = [];
});

describe('a replace with the case in front', () => {
  it('keeps the screen, changes its values in place and the address, and takes no history step', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationPush({ kind: 'clip' });
      await settle();
      const clip = front();
      const box = clip?.closest('.bl-navigation-screen');
      const length = history.length;
      for (const id of ['a', 'b', 'c']) {
        navigationReplace({ kind: 'clip', postId: id });
        await settle();
        expect(location.pathname).toBe(`/clips/${id}`);
        expect(front()).toBe(clip);
        expect(front()?.closest('.bl-navigation-screen')).toBe(box);
        expect(front()?.textContent).toBe(`clip:${id}`);
      }
      expect(built.clip).toBe(1);
      expect(screens()).toBe(2);
      expect(history.length).toBe(length);
      // Back leaves the screen: what was under it, as it was.
      navigationBack();
      await settle(20);
      expect(front()?.textContent).toBe('home:');
    } finally {
      dispose();
    }
  });
});

describe('a push of another address of a `@reuse` case', () => {
  it('is a new entry drawn by the same screen, and Back gives the values before back', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationPush({ kind: 'watch', id: 'A' });
      await settle();
      const watch = front();
      const player = document.createElement('video');
      watch?.appendChild(player);
      navigationPush({ kind: 'watch', id: 'B' });
      await settle();
      expect(location.pathname).toBe('/watch/B');
      expect(front()).toBe(watch);
      expect(player.isConnected).toBe(true);
      expect(front()?.textContent).toBe('watch:B');
      navigationPush({ kind: 'watch', id: 'C' });
      await settle();
      expect(front()?.textContent).toBe('watch:C');
      expect(built.watch).toBe(1);
      expect(screens()).toBe(2);
      expect(loads).toEqual(['home:', 'watch:A', 'watch:B', 'watch:C']);

      navigationBack();
      await settle(20);
      expect(location.pathname).toBe('/watch/B');
      expect(front()).toBe(watch);
      expect(front()?.textContent).toBe('watch:B');
      navigationBack();
      await settle(20);
      expect(front()?.textContent).toBe('watch:A');
      expect(built.watch).toBe(1);
      navigationBack();
      await settle(20);
      expect(front()?.textContent).toBe('home:');
      expect(screens()).toBe(1);
    } finally {
      dispose();
    }
  });

  it('keeps the stack native around it: another route pushed over it is its own screen, and Back returns to the same one', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationPush({ kind: 'watch', id: 'A' });
      await settle();
      const watch = front();
      navigationPush({ kind: 'watch', id: 'B' });
      await settle();
      navigationPush({ kind: 'p', id: '1' });
      await settle();
      expect(front()?.textContent).toBe('p:1');
      expect(watch?.isConnected).toBe(true);
      navigationBack();
      await settle(20);
      expect(front()).toBe(watch);
      expect(front()?.textContent).toBe('watch:B');
      navigationBack();
      await settle(20);
      expect(front()).toBe(watch);
      expect(front()?.textContent).toBe('watch:A');
    } finally {
      dispose();
    }
  });
});

describe('a push of another address of any other case', () => {
  it('is a screen of its own over the one before, which is kept', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      navigationPush({ kind: 'p', id: '1' });
      await settle();
      const first = front();
      navigationPush({ kind: 'p', id: '2' });
      await settle();
      expect(front()).not.toBe(first);
      expect(front()?.textContent).toBe('p:2');
      expect(first?.isConnected).toBe(true);
      expect(built.p).toBe(2);
      navigationBack();
      await settle(20);
      expect(front()).toBe(first);
      expect(front()?.textContent).toBe('p:1');
    } finally {
      dispose();
    }
  });
});
