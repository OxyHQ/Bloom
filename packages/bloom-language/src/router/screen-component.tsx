/**
 * `screen()`: a screen route file's default export, apart from `layout()` (components.tsx), so a
 * route that draws a screen carries Bloom's `Screen` and none of the navigators (`AppLayout`,
 * `TabView`, `Stack`). The body runs as the route's component, so it may call hooks.
 */
import type { ComponentType, ReactNode } from 'react';

import { EnvContext } from '../env';
import type { Child } from '../node';
import { useNavigatorEnv } from './navigator-env';
import { drawScreen } from './screen-host';

/**
 * A screen: it wraps the whole component, drawing one Bloom `Screen` whichever
 * branch the body returns (a loading, an error, the content); the root a
 * branch returns is the screen's content (a `Group` of several
 * views is several of the Screen's children), and the root's
 * screen modifiers are its chrome (`title`, `titleDisplay`, `subtitle`,
 * `topToolbar`, `toolbar`, `toolbarLeading`, `onBack`, `backLabel`,
 * `headingLevel`, `bottomToolbar`, `sheet`, `onReselect`); the root's `testID` names
 * the screen. A route file default-exports one; a screen a route renders with
 * props (a post's id) takes them as a component does. Bloom's `Screen` draws it; the top toolbar is Bloom's
 * TopToolbar, and on iOS inside a native stack the system navigation bar.
 *
 * A branch that is not a Screen says so: a root with `.ownScreen()` is a
 * surface of its own (Bloom's `CallScreen`), drawn as it is, and `null` draws
 * nothing (a story viewer with no story yet), as the same branches of a JSX
 * route do.
 *
 * ```ts
 * export default screen(function Saved() {
 *   const [filters, setFilters] = useState(false);
 *   return Embed(<SavedList />)
 *     .title(t('saved.title'))
 *     .toolbar(Button(Icon(RiFilter3Line)).label(t('saved.filter')).onPress(() => setFilters(true)))
 *     .sheet(filters, () => SavedFilters(), { onDismiss: () => setFilters(false) });
 * });
 *
 * export default screen(function Call() {
 *   const session = useCall();
 *   if (!session) return Text(t('calls.none')).title(t('calls.title'));
 *   return CallScreen(session.name, session.status, { controls: { onEndCall: end } }).ownScreen();
 * });
 * ```
 */
export function screen<P extends object = Record<string, never>>(
  body: (props: P) => Child,
): ComponentType<P> {
  // biome-ignore lint/correctness/noComponentHookFactories: screen() defines one route component per call by design
  function RouteScreen(props: P): ReactNode {
    const env = useNavigatorEnv();
    return <EnvContext.Provider value={env}>{drawScreen(body(props))}</EnvContext.Provider>;
  }
  RouteScreen.displayName = body.name || 'Screen';
  return RouteScreen;
}
