import { act, render } from '@testing-library/react-native';
import { BottomBar } from '../bottom-bar';
import {
  useTabPager,
  useTabPagerActions,
  type AppDestination,
  type TabPagerState,
} from '../tab-pager';
import { TabPagerBottomBar } from '../tab-pager/TabPagerBottomBar';
import { useTabPagerContext, type TabCommitter } from '../tab-pager/context';
import {
  barItemsOf,
  createPageModel,
  pagesOf,
  sidebarItemsOf,
  valueAtPage,
} from '../tab-pager/pages';
import { TabPagerLayout } from '../tab-pager/expo-router/TabPagerLayout';
import { TabPagerProvider } from '../tab-pager/expo-router/TabPagerProvider';
import { stateLeavingTab } from '../tab-pager/expo-router/leave-tab';

let mockPathname = '/';
const mockRouter = {
  canDismiss: jest.fn(() => false),
  dismissAll: jest.fn(),
  navigate: jest.fn(),
  prefetch: jest.fn(),
  replace: jest.fn(),
};
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useNavigation: () => {
    throw new Error('A binary without the native host must not require a navigation context');
  },
  usePathname: () => mockPathname,
  useIsFocused: () => true,
}));
jest.mock('../bottom-bar', () => ({ BottomBar: jest.fn(() => null) }));
// The layout's navigator: one call per layout render.
jest.mock('expo-router/ui', () => ({
  useTabsWithTriggers: jest.fn(() => ({
    state: { index: 0, routes: [], routeNames: ['camera', 'index', 'write', 'you'] },
    descriptors: {},
    navigation: { preload: () => {}, navigate: () => {} },
    NavigationContent: ({ children }: { children: unknown }) => children,
  })),
}));
jest.mock('../tab-pager/expo-router/TabPager', () => ({ TabPager: () => null }));

const Glyph = () => null;
/**
 * A page without a bar item sits left of Home, so page and bar indices differ;
 * Explore is a sidebar row and no page at all.
 */
const DESTINATIONS: AppDestination[] = [
  { name: 'camera', href: '/camera', page: true },
  { name: 'index', href: '/', preload: true, bar: true, label: 'Home', icon: Glyph },
  { name: 'explore', href: '/explore', label: 'Explore', icon: Glyph },
  { name: 'write', href: '/write', page: true },
  { name: 'you', href: '/you', preload: true, bar: true, label: 'You', icon: Glyph },
];
const PAGES = DESTINATIONS.filter((destination) => destination.name !== 'explore');

function mount(destinations: AppDestination[] = DESTINATIONS) {
  type Seen = TabPagerState & { register: (committer: TabCommitter) => void };
  const seen = { current: undefined as unknown as Seen };
  function Probe() {
    const context = useTabPagerContext();
    seen.current = { ...useTabPager(), register: context.registerCommitter };
    return <TabPagerBottomBar />;
  }
  const onReselect = jest.fn();
  const tree = () => (
    <TabPagerProvider destinations={destinations} onReselect={onReselect}>
      <Probe />
    </TabPagerProvider>
  );
  const view = render(tree());
  const committer = { commit: jest.fn(), leave: jest.fn() };
  return {
    get pager() {
      return seen.current;
    },
    navigator() {
      act(() => seen.current.register(committer));
      return committer;
    },
    landOn(pathname: string) {
      mockPathname = pathname;
      view.rerender(tree());
    },
    bar() {
      const [props] = jest.mocked(BottomBar).mock.lastCall ?? [];
      if (!props) throw new Error('the bar never rendered');
      return props;
    },
    onReselect,
  };
}

beforeEach(() => {
  mockPathname = '/';
  jest.clearAllMocks();
  mockRouter.canDismiss.mockReturnValue(false);
});

it('parks the highlight on the nearest bar item and hides the bar over a page without one', () => {
  const { barPositions, chromeHidden } = createPageModel(PAGES);
  expect(barPositions).toEqual([0, 0, 0, 1]);
  expect(chromeHidden).toEqual([1, 0, 1, 0]);
  // Interpolated between the two pages under the finger.
  expect(valueAtPage(barPositions, 2.5)).toBe(0.5);
  expect(valueAtPage(chromeHidden, 0.25)).toBe(0.75);
});

it('binds the bar to the pages: items, selection, presence and reselect', () => {
  const tabs = mount();
  const bar = tabs.bar();
  expect(bar.items.map((item) => item.name)).toEqual(['index', 'you']);
  expect(bar.value).toBe('index');
  expect(bar.activeProgress).toBe(tabs.pager.progress);
  expect(bar.hideProgress).toBe(tabs.pager.chromeProgress);
  act(() => bar.onValueChange('index'));
  expect(tabs.onReselect).toHaveBeenCalledWith('index');
  tabs.landOn('/camera');
  expect(tabs.bar().value).toBe('');
});

it('arms no press-in on the bar when no destination prepares', () => {
  const tabs = mount();
  expect(tabs.bar().onValuePressIn).toBeUndefined();
  // The provider still answers it, as a no-op.
  act(() => tabs.pager.prepareDestination?.('you'));
  expect(mockRouter.navigate).not.toHaveBeenCalled();
});

it('runs a destination’s prepare on press-in, but not the one in front, and never navigates', () => {
  const prepareYou = jest.fn();
  const prepareHome = jest.fn();
  const tabs = mount(
    DESTINATIONS.map((destination) =>
      destination.name === 'you'
        ? { ...destination, prepare: prepareYou }
        : destination.name === 'index'
          ? { ...destination, prepare: prepareHome }
          : destination,
    ),
  );
  const navigator = tabs.navigator();
  const bar = tabs.bar();
  expect(bar.onValuePressIn).toBe(tabs.pager.prepareDestination);
  act(() => bar.onValuePressIn?.('you'));
  expect(prepareYou).toHaveBeenCalledTimes(1);
  // Home is in front: pressing it is a reselect, with nothing to get ready.
  act(() => bar.onValuePressIn?.('index'));
  expect(prepareHome).not.toHaveBeenCalled();
  // A press-in is a hint: nothing is selected or navigated until the press lands.
  expect(navigator.commit).not.toHaveBeenCalled();
  expect(mockRouter.navigate).not.toHaveBeenCalled();
  expect(tabs.bar().value).toBe('index');
  act(() => tabs.bar().onValueChange('you'));
  expect(navigator.commit).toHaveBeenCalledWith('you');
  expect(prepareYou).toHaveBeenCalledTimes(1);
});

it('presses a destination the same way from anywhere: a page, a place, an action', () => {
  const tabs = mount();
  tabs.navigator();
  act(() => tabs.pager.selectDestination('explore'));
  expect(mockRouter.navigate).toHaveBeenCalledWith('/explore');
  tabs.landOn('/explore');
  act(() => tabs.pager.selectDestination('explore'));
  expect(tabs.onReselect).toHaveBeenCalledWith('explore');
  expect(tabs.bar().value).toBe('');
});

it('navigates by href and moves the highlight in bar units without a navigator', () => {
  const tabs = mount();
  act(() => tabs.pager.selectTab('you'));
  expect(mockRouter.navigate).toHaveBeenCalledWith('/you');
  expect(tabs.pager.progress.value).toBe(1);
  expect(mockRouter.dismissAll).not.toHaveBeenCalled();
});

it('commits through the navigator, dismissing only a pushed route', () => {
  mockRouter.canDismiss.mockReturnValue(true);
  const tabs = mount();
  const navigator = tabs.navigator();
  tabs.landOn('/camera');
  act(() => tabs.pager.selectTab('index'));
  expect(mockRouter.dismissAll).not.toHaveBeenCalled();
  tabs.landOn('/p/1');
  act(() => tabs.pager.selectTab('index'));
  expect(mockRouter.dismissAll).toHaveBeenCalledTimes(1);
  expect(navigator.commit).toHaveBeenCalledWith('index');
  expect(mockRouter.navigate).not.toHaveBeenCalled();
});

it('leaves a page through the navigator, or replaces it without one', () => {
  const tabs = mount();
  act(() => tabs.pager.leaveTab('write', 'index'));
  expect(mockRouter.replace).toHaveBeenCalledWith('/');
  const navigator = tabs.navigator();
  act(() => tabs.pager.leaveTab('write', 'index'));
  expect(navigator.leave).toHaveBeenCalledWith('write', 'index');
});

it('shows the bar on a route pushed over a page that hides it, pager or not', () => {
  const tabs = mount();
  tabs.navigator();
  tabs.landOn('/write');
  expect(tabs.pager.chromeProgress.value).toBe(1);
  tabs.landOn('/p/1');
  expect(tabs.pager.activePage).toBeNull();
  expect(tabs.pager.chromeProgress.value).toBe(0);
});

it('does not re-render the tabs layout when only the page in front changes', () => {
  const { useTabsWithTriggers } = jest.requireMock('expo-router/ui');
  const layout = <TabPagerLayout />;
  const tree = () => <TabPagerProvider destinations={DESTINATIONS}>{layout}</TabPagerProvider>;
  const view = render(tree());
  const renders = jest.mocked(useTabsWithTriggers).mock.calls.length;
  expect(renders).toBeGreaterThan(0);
  for (const pathname of ['/you', '/p/1', '/camera']) {
    mockPathname = pathname;
    view.rerender(tree());
  }
  expect(useTabsWithTriggers).toHaveBeenCalledTimes(renders);
});

const readerRenders = { actions: 0, pager: 0 };
let lastActions: ReturnType<typeof useTabPagerActions> | undefined;
function ActionsReader() {
  lastActions = useTabPagerActions();
  readerRenders.actions++;
  return null;
}
function PagerReader() {
  useTabPager();
  readerRenders.pager++;
  return null;
}

it('does not re-render a reader of the actions alone when only the page in front changes', () => {
  const readers = (
    <>
      <ActionsReader />
      <PagerReader />
    </>
  );
  mockPathname = '/';
  const tree = () => <TabPagerProvider destinations={DESTINATIONS}>{readers}</TabPagerProvider>;
  const view = render(tree());
  const { actions, pager } = readerRenders;
  for (const pathname of ['/you', '/p/1', '/camera']) {
    mockPathname = pathname;
    view.rerender(tree());
  }
  expect(readerRenders.actions).toBe(actions);
  expect(readerRenders.pager).toBe(pager + 3);
  expect(lastActions).not.toHaveProperty('activePage');
  expect(lastActions?.pages.map((page) => page.name)).toEqual(PAGES.map((page) => page.name));
});

it('drops the page being left from the back history', () => {
  const state = {
    key: 'tabs',
    index: 2,
    routes: [
      { key: 'i', name: 'index' },
      { key: 'w', name: 'write' },
      { key: 'y', name: 'you' },
    ],
    history: [
      { type: 'route', key: 'i' },
      { type: 'route', key: 'w' },
      { type: 'route', key: 'y' },
    ],
  };
  expect(stateLeavingTab(state, 'write', 'index')).toEqual({
    ...state,
    index: 0,
    history: [
      { type: 'route', key: 'y' },
      { type: 'route', key: 'i' },
    ],
  });
  expect(stateLeavingTab(state, 'write', 'missing')).toBeNull();
});

it('orders a sidebar row after another with sidebarAfter, leaving the bar in declaration order', () => {
  const icon = () => null;
  const destinations: AppDestination[] = [
    { name: 'index', href: '/', bar: true, label: 'Home', icon },
    { name: 'explore', href: '/explore', label: 'Explore', icon },
    { name: 'videos', href: '/videos', bar: true, label: 'Videos', icon },
    { name: 'you', href: '/you', bar: true, label: 'You', icon, sidebarAfter: 'index' },
  ];
  expect(sidebarItemsOf(destinations).map((item) => item.key)).toEqual([
    'index',
    'you',
    'explore',
    'videos',
  ]);
  expect(barItemsOf(pagesOf(destinations)).map((item) => item.name)).toEqual([
    'index',
    'videos',
    'you',
  ]);
});

it('uses the retained pager selection for an opt-in contextual bar on a pushed route', () => {
  mockPathname = '/you';
  const tree = () => (
    <TabPagerProvider destinations={DESTINATIONS}>
      <TabPagerBottomBar routeBehavior="contextual" actionBehavior="dock" />
    </TabPagerProvider>
  );
  const view = render(tree());
  expect(jest.mocked(BottomBar).mock.calls.slice(-1)[0]?.[0].value).toBe('you');
  mockPathname = '/p/detail';
  view.rerender(tree());
  const contextual = jest.mocked(BottomBar).mock.calls.slice(-1)[0]?.[0];
  expect(contextual?.value).toBe('you');
  expect(contextual?.hideProgress).toBeUndefined();
  expect(contextual?.activeProgress).toBeUndefined();
});
