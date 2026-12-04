/**
 * Bloom's shell and router families as named stand-ins, and the pager and the
 * router as values a test sets: what the router's hosts hand them is the
 * contract under test.
 */
import {
  createContext,
  createElement,
  useContext,
  useImperativeHandle,
  type ReactNode,
  type Ref,
} from 'react';

/** A host of that name that also draws the slots it is given, as the real one does. */
function slotted(name: string, slots: readonly string[]) {
  // biome-ignore lint/correctness/noComponentHookFactories: one stand-in per slotted component, at module scope
  return function Stand(props: Record<string, unknown>) {
    return createElement(name, props, ...slots.map((slot) => props[slot] as ReactNode));
  };
}

export const AppShell = slotted('AppShell', ['bottomBar', 'children']);
export const AppShellMenuButton = 'AppShellMenuButton';
/** A Screen around a point, as Bloom's own context says (`useScreenContext`): null outside one. */
const ScreenAround = createContext<object | null>(null);
const SCREEN = {};
const ScreenHost = slotted('Screen', ['topToolbar', 'children', 'bottomBar']);
export function Screen(props: Record<string, unknown>) {
  return createElement(ScreenAround.Provider, { value: SCREEN }, createElement(ScreenHost, props));
}
export function useScreenContext(): object | null {
  return useContext(ScreenAround);
}
export const ScreenScrollView = 'ScreenScrollView';
/** The pages each `ScreenPager` was asked to scroll to, through its handle, in order. */
export const pagerScrolls: number[] = [];
export function ScreenPager({ ref, ...props }: { ref?: Ref<unknown> } & Record<string, unknown>) {
  useImperativeHandle(ref, () => ({ scrollToIndex: (index: number) => pagerScrolls.push(index) }));
  return createElement('ScreenPager', props);
}
export const Dialog = slotted('Dialog', ['children']);
export const BottomSheet = slotted('BottomSheet', ['children', 'footer']);
export const TabPagerLayout = 'TabPagerLayout';
export const TabPagerProvider = slotted('TabPagerProvider', ['children']);
export const Slot = 'Slot';

export function stackSceneLayout({ children }: { children: ReactNode }) {
  return createElement('StackScene', null, children);
}

interface Page {
  name: string;
  href: string;
  label?: string;
  icon?: unknown;
  activeIcon?: unknown;
  badge?: number;
  bar?: boolean;
  prepare?: () => void;
}

export const pager = {
  pages: [] as Page[],
  activePage: null as string | null,
  progress: { value: 0 },
  chromeProgress: { value: 0 },
  selectTab: jest.fn(),
  leaveTab: jest.fn(),
  selectDestination: jest.fn(),
  /** Set by a test: a Bloom older than the press-in has none. */
  prepareDestination: undefined as ((name: string) => void) | undefined,
};

export function useTabPager() {
  return pager;
}

export function useTabPagerActions() {
  return pager;
}

export const router = { push: jest.fn(), back: jest.fn() };

export function useRouter() {
  return router;
}

export { useScreenVisible } from './bloom-runtime';
