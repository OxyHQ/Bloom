/** @jest-environment jsdom */
jest.mock('../../../../../src/fonts/font-urls.web', () => ({}));

import { installRoutes, mount, m$title, Text, VStack } from '../index';
import {
  navigationBack,
  navigationCanGoBack,
  navigationHref,
  navigationPush,
  navigationReplace,
  navigationRoot,
  routeOfPath,
  routePath,
} from '../navigator';

const table = {
  root: 'home',
  routes: {
    home: [],
    c: [{ label: 'id', type: 'String' }],
    agents: [{ label: 'id', type: 'String?' }],
    page: [{ label: 'n', type: 'Int' }],
    trendGraph: [],
  },
  tabs: [],
};

const screen = (route: { kind: string; [label: string]: unknown }) =>
  m$title(VStack(Text(`${route.kind}:${String(route.id ?? route.n ?? '')}`)), route.kind);

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));
const shown = () => document.querySelector('.bl-navigation-stack')?.textContent ?? '';

beforeEach(() => {
  installRoutes(table);
  history.replaceState(null, '', '/');
  document.body.innerHTML = '';
});

describe('routes and paths', () => {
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
});

describe('the stack', () => {
  it('draws the root, pushes over it, goes back with the browser, and replaces', async () => {
    const dispose = mount(() => navigationRoot(screen), document.body);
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
      const back = document.querySelector<HTMLElement>('.bl-top-toolbar-back');
      expect(back).not.toBeNull();
      navigationReplace({ kind: 'c', id: '43' });
      await settle();
      expect(location.pathname).toBe('/c/43');
      expect(shown()).toContain('c:43');
      navigationBack();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(location.pathname).toBe('/');
      expect(shown()).toContain('home:');
      expect(document.querySelector('.bl-top-toolbar-back')).toBeNull();
    } finally {
      dispose();
    }
  });

  it('opens the screen a link names, with the root under it', async () => {
    history.replaceState(null, '', '/c/7');
    const dispose = mount(() => navigationRoot(screen), document.body);
    try {
      await settle();
      expect(shown()).toContain('c:7');
      expect(navigationCanGoBack()).toBe(true);
    } finally {
      dispose();
    }
  });
});
