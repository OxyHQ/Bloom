/** @jest-environment jsdom */
// `present(route)` and `complete(value)` on the DOM: a screen opened over the one in front hands a value back to the
// screen that awaited it, and any other way it goes (Back, a replace, the stack gone) answers none.

import { installRoutes, m$title, mount, Text, VStack } from '../index';
import {
  navigationBack,
  navigationComplete,
  navigationPresent,
  navigationPush,
  navigationReplace,
  navigationRoot,
} from '../navigator';
import { traversed } from './traversal';

const table = {
  root: 'home',
  routes: { home: [], picker: [], details: [{ label: 'id', type: 'String' }], search: [] },
  tabs: [],
};

const screen = (route: { kind: string; [label: string]: unknown }) =>
  m$title(VStack(Text(`${route.kind}:${String(route.id ?? '')}`)), route.kind);

// A Back on the page's stack lands in a later task, with its `popstate`: wait for it, then `ms`.
const settle = (ms = 20) => traversed(ms);
const shown = () => document.querySelector('.bl-navigation-stack')?.textContent ?? '';

let dispose: (() => void) | undefined;

beforeEach(async () => {
  installRoutes(table as never, {});
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
  dispose = mount(() => navigationRoot([], [], undefined, screen), document.body);
  await settle();
});

afterEach(() => {
  dispose?.();
  dispose = undefined;
});

describe('present(route)', () => {
  it('opens the route and returns what its screen completes with, back on the screen that presented it', async () => {
    const result = navigationPresent({ kind: 'picker' });
    await settle();
    expect(location.pathname).toBe('/picker');
    expect(shown()).toContain('picker:');
    navigationComplete(['a.png', 'b.png']);
    await expect(result).resolves.toEqual(['a.png', 'b.png']);
    await settle(50);
    expect(location.pathname).toBe('/');
    expect(shown()).toContain('home:');
  });

  it('returns none when the screen goes another way: Back, or a replace', async () => {
    const backed = navigationPresent({ kind: 'picker' });
    await settle();
    navigationBack();
    await settle(50);
    await expect(backed).resolves.toBeUndefined();
    expect(location.pathname).toBe('/');

    const replaced = navigationPresent({ kind: 'picker' });
    await settle();
    navigationReplace({ kind: 'search' });
    await settle();
    await expect(replaced).resolves.toBeUndefined();
  });

  it('keeps waiting while a screen is pushed over it, and completes the latest presentation first', async () => {
    const outer = navigationPresent<{ kind: string }>({ kind: 'picker' });
    await settle();
    navigationPush({ kind: 'details', id: '1' });
    await settle();
    const inner = navigationPresent({ kind: 'picker' });
    await settle();
    navigationComplete('inner');
    await expect(inner).resolves.toBe('inner');
    await settle(50);
    expect(shown()).toContain('details:1');
    let settled = false;
    void outer.then(() => {
      settled = true;
    });
    await settle();
    expect(settled).toBe(false);
    // Completing from the screen over the presented one closes both, back to the screen under the presentation.
    navigationComplete(7);
    await expect(outer).resolves.toBe(7);
    await settle(50);
    expect(location.pathname).toBe('/');
  });

  it('is dismiss() with no presentation open', async () => {
    navigationPush({ kind: 'details', id: '2' });
    await settle();
    navigationComplete('ignored');
    await settle(50);
    expect(location.pathname).toBe('/');
  });

  it('returns none when the stack goes away', async () => {
    const pending = navigationPresent({ kind: 'picker' });
    await settle();
    dispose?.();
    dispose = undefined;
    await expect(pending).resolves.toBeUndefined();
  });
});
