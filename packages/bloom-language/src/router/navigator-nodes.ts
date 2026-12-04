/**
 * The navigators a layout draws (`AppLayout`, `Stack`, `TabView`), as data. Each constructor
 * declares the host that draws its node (`defineNavigator`), so a layout carries only the
 * navigators it makes: one of a `VStack` carries no AppShell, tab pager or bottom bar (Mention's
 * boot chunk, `__tests__/boot-chunk.test.ts`). The other navigation nodes are nodes.ts's.
 */
import {
  Node,
  type AppLayoutView,
  type Child,
  type NavStackView,
  type RouteView,
  type TabNavigatorView,
} from '../node';
import { AppLayoutHost } from './app-layout';
import { defineNavigator } from './navigators';
import { StackHost } from './stack';
import { TabViewHost } from './tabs';

const NO_CHILDREN: readonly Child[] = [];

/**
 * The app's root layout: Bloom's `AppShell` with the navigator in it, the
 * navigation the shell draws from the `TabPagerProvider` above it (the
 * sidebar's rows, the bottom bar), and the primary action.
 *
 * ```ts
 * export default layout(() =>
 *   AppLayout(Stack('(tabs)', Sheet('compose'), 'p/[id]/boost'))
 *     .primaryAction(RiQuillPenLine, t('sidebar.compose'), 'write')
 *     .bottomBar(signedIn)
 *     .shell((navigator) => ({ panelLayout: { panels: [{ id: 'main', role: 'main', content: navigator }] } })),
 * );
 * ```
 *
 * A shell view takes its page as content instead, SwiftUI's way (`AppLayout { content }` in a
 * `.bloom` shell): the page is drawn as a screen in the panel that holds the navigator, and the
 * build's entry draws `Shell { Page() }` (`bloomc --layout Mod/Shell --view Mod/Page`).
 */
export function AppLayout(navigator: Child): AppLayoutView {
  defineNavigator('appLayout', AppLayoutHost);
  return new Node('appLayout', { navigator }, NO_CHILDREN);
}

/**
 * A stack of routes. Each name is a route of the layout's directory, pushed
 * over the ones before it; `Sheet(name)` presents one as a sheet. With no
 * names, the directory's routes as expo-router finds them.
 *
 * - iOS: expo-router's native `Stack`, so a screen's `TopToolbar` is the system
 *   navigation bar and a `Sheet` is the system's page sheet.
 * - Android and OxyOS: `ExperimentalStack`, whose back consumes Android's
 *   predictive gesture (every native stack of the app must be one); a `Sheet`
 *   is pushed.
 * - The web: the route in place (`Slot`), so the document scrolls and sticky
 *   chrome works; a `Sheet` is the route in place too.
 */
export function Stack(...routes: (string | RouteView)[]): NavStackView {
  defineNavigator('navStack', StackHost);
  return new Node('navStack', { routes }, NO_CHILDREN);
}

/**
 * The tabs group's navigator over the `TabPagerProvider`'s pages: the system
 * tab bar on iOS (expo-router's `NativeTabs`), Bloom's swipe pager under the
 * shell's bottom bar on Android and OxyOS, the routed page on the web.
 */
export function TabView(): TabNavigatorView {
  defineNavigator('tabView', TabViewHost);
  return new Node('tabView', null, NO_CHILDREN);
}
