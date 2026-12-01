/**
 * `@oxy.so/bloom-language/router`: navigation in the language, on
 * expo-router. The only part of the language that imports expo-router.
 */
export { layout } from './components';
export { screen } from './screen-component';
// `Slot()` in Bloom: expo-router's `<Slot />`, a deck panel's own on the web.
export { Slot } from '@oxy.so/bloom/panel-routing/expo-router';
export { useScreenFocus } from './screen-focus';
export { AppLayout, Stack, TabView } from './navigator-nodes';
export { Destination, navigate, Panel, Sheet } from './nodes';
export { routeParam, routeParams } from './route-params';
// `@Environment(\.pathname)` in Bloom: expo-router's path, a deck panel's own on the web.
export { usePathname } from '@oxy.so/bloom/panel-routing/expo-router';
// `Redirect(to:)` in Bloom: expo-router's `<Redirect href>`, a deck panel's own on the web.
export { Redirect } from '@oxy.so/bloom/panel-routing/expo-router';
export { push, replace } from './href';
export type { RouteParamKind } from './route-params';
export { useNavigator } from './navigator-env';
export type { PrimaryDestination } from './primary';
export { useShellSidebar } from './shell-sidebar';
export type { ShellSidebar } from './shell-sidebar';
