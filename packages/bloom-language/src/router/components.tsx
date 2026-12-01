/**
 * `layout()`: a layout route file's default export (`screen()` is screen-component.tsx's, so a
 * route that draws a screen carries no navigator), from a body that
 * returns language nodes. The body runs as the route's component, so it may
 * call hooks. It provides the environment's navigator (Bloom's panel-aware
 * router, so a deck panel's routes push in that panel on the web), which
 * `navigate()` presses go through.
 */
import type { ComponentType, ReactNode } from 'react';

import { EnvContext } from '../env';
import type { Child } from '../node';
import { LanguageStyles } from '../render';
import { useNavigatorEnv } from './navigator-env';
import { drawNavigation } from './navigators';

/**
 * A layout route (`_layout.tsx`): what its directory's routes render in, a
 * navigator (`AppLayout`, `Stack`, `TabView`) or any view.
 *
 * ```ts
 * // app/(app)/(tabs)/_layout.tsx
 * export default layout(() => TabView());
 * ```
 */
export function layout(body: () => Child): ComponentType {
  // A factory of components is what layout() is: called once per route file, at module scope.
  // biome-ignore lint/correctness/noComponentHookFactories: layout() defines one route component per call by design
  function Layout(): ReactNode {
    const env = useNavigatorEnv();
    // The outermost layout writes the language's sheets into server-rendered HTML.
    return (
      <LanguageStyles>
        <EnvContext.Provider value={env}>{drawNavigation(body())}</EnvContext.Provider>
      </LanguageStyles>
    );
  }
  Layout.displayName = body.name || 'Layout';
  return Layout;
}
