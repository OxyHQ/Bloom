/**
 * @jest-environment node
 *
 * The Bloom router (`stdlib/Bloom/router.ts`) and its deep links (`stdlib/Bloom/routing.ts`),
 * over stand-ins: react-native-screens' stack as host names, and a pager that reports its
 * first page as react-native-pager-view 9 does on Android (a `PageSelected` with no swipe).
 * A malformed link opens nothing and throws nothing; a cold link to a sheet stays open over
 * the tabs after the pager's first report.
 */
import {
  act,
  createElement,
  forwardRef,
  type ReactNode,
  useEffect,
  useImperativeHandle,
} from 'react';
import TestRenderer, { type ReactTestRenderer } from 'react-test-renderer';

import { Text } from '@oxy.so/bloom-language';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const link: { initial: string | null } = { initial: null };

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  BackHandler: { addEventListener: () => ({ remove: () => {} }) },
  Linking: {
    getInitialURL: () => Promise.resolve(link.initial),
    addEventListener: () => ({ remove: () => {} }),
  },
  StyleSheet: {
    absoluteFill: {},
    hairlineWidth: 0.5,
    create: <T,>(styles: T) => styles,
    flatten: (style: unknown) => style,
  },
}));
jest.mock('@oxy.so/bloom/theme', () => ({
  ...jest.requireActual('@oxy.so/bloom/theme'),
  useThemeColor: () => 'rgb(255 255 255)',
}));
jest.mock('react-native-screens', () => ({
  ScreenStack: ({ children }: { children?: ReactNode }) =>
    createElement('ScreenStack', null, children),
  ScreenStackItem: ({ children, ...props }: { children?: ReactNode }) =>
    createElement('ScreenStackItem', props, children),
}));
jest.mock(
  'react-native-pager-view',
  () => {
    type Props = {
      initialPage: number;
      children?: ReactNode;
      onPageSelected?: (e: { nativeEvent: { position: number } }) => void;
    };
    // Android's pager (react-native-pager-view 9): its first page is reported as selected.
    const PagerView = forwardRef<{ setPage(page: number): void }, Props>(function PagerView(
      { initialPage, children, onPageSelected },
      ref,
    ) {
      useImperativeHandle(ref, () => ({ setPage: () => {} }), []);
      // biome-ignore lint/correctness/useExhaustiveDependencies: the page it starts on, reported once
      useEffect(() => {
        onPageSelected?.({ nativeEvent: { position: initialPage } });
      }, []);
      return createElement('PagerView', null, children);
    });
    return { __esModule: true, default: PagerView };
  },
  { virtual: true },
);

import { bloomRouter, RouterStore, type RouterSpec } from '../stdlib/Bloom/router';
import {
  navigationRoot,
  registerNavigation,
  type Route,
  routeOfPath,
  routePath,
} from '../stdlib/Bloom/routing';
import { toElement } from '@oxy.so/bloom-language';

const Glyph = () => null;

const spec: RouterSpec = {
  root: 'home',
  routes: { home: [], search: [], about: [], post: ['id'] },
  sheets: ['about'],
  tabs: [
    { route: 'home', title: 'Home', icon: Glyph },
    { route: 'search', title: 'Search', icon: Glyph },
  ],
  read: {
    home: () => 'home',
    search: () => 'search',
    about: () => 'about',
    post: (params) => ({ tag: 'post', id: params.id }),
  },
};

const tagOf = (route: Route) => (typeof route === 'string' ? route : route.tag);

// The one list both route tables hold to (the Kotlin host's RouteTable has the same cases):
// a case's segment is its name in kebab-case, and an Optional last value may be left off.
test('a multi-word case is its kebab path and an Optional last value may be absent', () => {
  const table = {
    root: 'home',
    routes: { home: [], trendGraph: [], search: ['query?'], p: ['id'], liveRoom: ['id', 'tab?'] },
  };
  expect(routePath('trendGraph', table)).toBe('/trend-graph');
  expect(routeOfPath('https://mention.org/trend-graph', table)).toEqual({
    tag: 'trendGraph',
    params: {},
  });
  expect(routeOfPath('/trendGraph', table)).toBeUndefined();
  expect(routePath({ tag: 'search', query: undefined }, table)).toBe('/search');
  expect(routePath({ tag: 'search', query: 'bloom lang' }, table)).toBe('/search/bloom%20lang');
  expect(routeOfPath('/search', table)).toEqual({ tag: 'search', params: {} });
  expect(routeOfPath('/search/bloom%20lang', table)).toEqual({
    tag: 'search',
    params: { query: 'bloom lang' },
  });
  expect(routeOfPath('/search/a/b', table)).toBeUndefined();
  // Only the last value may be absent; a required one never.
  expect(routeOfPath('/p', table)).toBeUndefined();
  expect(routePath({ tag: 'liveRoom', id: '7', tab: undefined }, table)).toBe('/live-room/7');
  expect(routeOfPath('/live-room/7/chat', table)).toEqual({
    tag: 'liveRoom',
    params: { id: '7', tab: 'chat' },
  });
  expect(routeOfPath('/live-room', table)).toBeUndefined();
});

test('a link with a malformed escape names no route and opens nothing', () => {
  expect(routeOfPath('demo://post/%E0%A4%A', spec)).toBeUndefined();
  expect(routeOfPath('https://example.com/post/100%', spec)).toBeUndefined();
  // A well-formed escape is still decoded.
  expect(routeOfPath('demo://post/a%20b', spec)).toEqual({ tag: 'post', params: { id: 'a b' } });
  const store = new RouterStore(spec);
  expect(store.open('demo://post/%E0%A4%A')).toBe(false);
  expect(store.get().entries.map((e) => tagOf(e.route))).toEqual(['home']);
});

test('a cold link to a sheet stays open after the pager reports its first page', async () => {
  link.initial = 'demo://about';
  const table = bloomRouter(spec);
  registerNavigation(table);
  const app = navigationRoot([], [], undefined, (route: Route) => Text(tagOf(route)));
  let r: ReactTestRenderer | undefined;
  await act(async () => {
    r = TestRenderer.create(toElement(app));
  });
  const screens = (r as ReactTestRenderer).root.findAll(
    (n) => (n.type as string) === 'ScreenStackItem' && n.props.screenId !== undefined,
  );
  expect(screens.map((s) => s.props.stackPresentation)).toEqual(['push', 'formSheet']);
  // A swipe to another tab still selects it (and closes what was over the tabs).
  const pager = (r as ReactTestRenderer).root.find(
    (n) => typeof n.props.onPageSelected === 'function',
  );
  act(() => pager.props.onPageSelected({ nativeEvent: { position: 1 } }));
  const after = (r as ReactTestRenderer).root.findAll(
    (n) => (n.type as string) === 'ScreenStackItem' && n.props.screenId !== undefined,
  );
  expect(after).toHaveLength(1);
  expect(
    (r as ReactTestRenderer).root.find((n) => (n.type as string) === 'BottomBar').props.value,
  ).toBe('search');
  act(() => (r as ReactTestRenderer).unmount());
});

test('canDismiss: a route over the first, or a tab other than the root', () => {
  const store = new RouterStore(spec);
  expect(store.canGoBack()).toBe(false);
  store.push({ tag: 'post', id: '1' });
  expect(store.canGoBack()).toBe(true);
  store.back();
  expect(store.canGoBack()).toBe(false);
});

test('with no stack registered, dismiss and canDismiss are expo-router’s back', () => {
  jest.isolateModules(() => {
    const back = jest.fn();
    jest.doMock('expo-router', () => ({ router: { back, canGoBack: () => true } }), {
      virtual: true,
    });
    const routing = require('../stdlib/Bloom/routing') as typeof import('../stdlib/Bloom/routing');
    expect(routing.navigationCanGoBack()).toBe(true);
    routing.navigationBack();
    expect(back).toHaveBeenCalledTimes(1);
  });
});
