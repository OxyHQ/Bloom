/**
 * The environment's navigator for a route (`layout()`, `screen()`): Bloom's panel-aware router,
 * so a deck panel's routes push in that panel on the web, which `navigate()` presses go through.
 */
import { useContext, useMemo } from 'react';
import type { Href } from 'expo-router';
import { useRouter } from '@oxy.so/bloom/panel-routing/expo-router';

import { EnvContext, navigatorEnv, type Env, type Navigate } from '../env';

export function useNavigatorEnv(): Env {
  const router = useRouter();
  return useMemo(
    () =>
      navigatorEnv((href, params, options) => {
        const to = (params ? { pathname: href, params } : href) as Href;
        if (options?.replace) router.replace(to);
        else router.push(to);
      }),
    [router],
  );
}

/**
 * A view's router, which its `navigate(…)`s go through (a compiled view reads it once, as a TSX
 * component reads `useRouter()`): the navigator of the `layout()` or `screen()` it is drawn in,
 * else Bloom's panel-aware router (a deck panel's own on the web, expo-router's elsewhere).
 */
export function useNavigator(): Navigate {
  const { navigate } = useContext(EnvContext);
  const router = useRouter();
  return useMemo<Navigate>(
    () =>
      navigate ??
      ((href, params, options) => {
        const to = (params ? { pathname: href, params } : href) as Href;
        if (options?.replace) router.replace(to);
        else router.push(to);
      }),
    [navigate, router],
  );
}
