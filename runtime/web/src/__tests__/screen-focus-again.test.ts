/** @jest-environment jsdom */
// `.onScreenFocus(initial: false)` (`$screenFocus(fn, false)`) and `watchScreenFocus(fn, false)`: a screen that became visible again. The body runs each time
// the screen is in front again (Back to it, its tab chosen again, the page shown again while it is the one in front), never at its first appearance (its own
// load reads what it shows then), never while it is covered by a push, while another tab is shown, or while the page is hidden.

import {
  $screenFocus,
  installRoutes,
  m$title,
  mount,
  Text,
  VStack,
  watchScreenFocus,
} from '../index';
import { navigationBack, navigationPush, navigationRoot } from '../navigator';
import { traversed } from './traversal';

const table = {
  root: 'home',
  routes: { home: [], explore: [], c: [{ label: 'id', type: 'String' }] },
  tabs: [],
};

const settle = (ms = 0) => traversed(ms);
/** The app has a press once the control's mark of it is painted (`choice.ts`): a frame, or the wait a page without frames gets. */
const painted = () => new Promise<void>((resolve) => setTimeout(resolve, 120));

/** Each time a screen's `.onScreenFocus(initial: false)` ran, by its route. */
let again: string[];

const screen = (route: { kind: string; id?: string }) => {
  const name = `${route.kind}:${route.id ?? ''}`;
  $screenFocus(() => {
    again.push(name);
    return undefined;
  }, false);
  const view = VStack(Text(name));
  view.classList.add('screen');
  view.dataset.name = name;
  return m$title(view, route.kind);
};

const front = () =>
  document.querySelector<HTMLElement>('.bl-navigation-screen:not([hidden]) .screen');

let visibility: DocumentVisibilityState;
/** The page hidden (the app sent to the background) or shown again. */
function pageShown(shown: boolean): void {
  visibility = shown ? 'visible' : 'hidden';
  document.dispatchEvent(new Event('visibilitychange'));
}

beforeAll(() => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
});

beforeEach(() => {
  installRoutes(table as never, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  visibility = 'visible';
  again = [];
});

describe('a screen of a stack', () => {
  it('runs nothing at its first appearance, and runs once each time Back shows it again', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      expect(front()?.dataset.name).toBe('home:');
      expect(again).toEqual([]);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      // Pushed: its own first appearance, and home covered.
      expect(again).toEqual([]);
      navigationBack();
      await settle(20);
      expect(front()?.dataset.name).toBe('home:');
      expect(again).toEqual(['home:']);
      navigationPush({ kind: 'c', id: '2' });
      await settle();
      navigationBack();
      await settle(20);
      expect(again).toEqual(['home:', 'home:']);
    } finally {
      dispose();
    }
  });

  it('runs when the page is shown again while it is in front, and not while it is covered', async () => {
    const dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
    try {
      await settle();
      pageShown(false);
      pageShown(true);
      expect(again).toEqual(['home:']);
      navigationPush({ kind: 'c', id: '1' });
      await settle();
      pageShown(false);
      pageShown(true);
      // The screen in front was shown again; home, covered, was not.
      expect(again).toEqual(['home:', 'c:1']);
    } finally {
      dispose();
    }
  });
});

describe('a page of a tab bar', () => {
  const tabs = [
    { route: { kind: 'home' }, title: 'Home', icon: 'home' },
    { route: { kind: 'explore' }, title: 'Explore', icon: 'explore' },
  ];
  const tab = (n: number) => document.querySelectorAll<HTMLElement>('.bl-bottom-tab')[n]!;

  it('runs each time its tab is chosen again, never at its first choice nor while another tab is shown', async () => {
    const dispose = mount(() => navigationRoot(tabs, [], undefined, screen), document.body);
    try {
      await settle();
      tab(1).click();
      await painted();
      expect(front()?.dataset.name).toBe('explore:');
      // Explore drawn the first time; Home left.
      expect(again).toEqual([]);
      pageShown(false);
      pageShown(true);
      // Only the tab shown came back with the page.
      expect(again).toEqual(['explore:']);
      tab(0).click();
      await painted();
      expect(front()?.dataset.name).toBe('home:');
      expect(again).toEqual(['explore:', 'home:']);
      tab(1).click();
      await painted();
      expect(again).toEqual(['explore:', 'home:', 'explore:']);
    } finally {
      dispose();
    }
  });
});

describe('watchScreenFocus', () => {
  it('outside a stack, follows the page: again each time it is shown, until its end', () => {
    const seen: string[] = [];
    const stop = watchScreenFocus(() => {
      seen.push('+');
      return () => seen.push('-');
    }, false);
    expect(seen).toEqual([]);
    pageShown(false);
    pageShown(true);
    expect(seen).toEqual(['+']);
    pageShown(false);
    expect(seen).toEqual(['+', '-']);
    pageShown(true);
    stop();
    expect(seen).toEqual(['+', '-', '+', '-']);
    pageShown(false);
    pageShown(true);
    expect(seen).toEqual(['+', '-', '+', '-']);
  });

  it('with `initial`, runs at the first focus too, as `.onScreenFocus` does', () => {
    const seen: number[] = [];
    const stop = watchScreenFocus(() => {
      seen.push(1);
    });
    expect(seen).toEqual([1]);
    stop();
  });
});
