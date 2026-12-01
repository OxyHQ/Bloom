/**
 * The environment's navigator for a route (`layout()`, `screen()`): Bloom's panel-aware router,
 * so a deck panel's routes push in that panel on the web, which `navigate()` presses go through.
 */
import { useMemo } from 'react';
import type { Href } from 'expo-router';
import { useRouter } from '@oxy.so/bloom/panel-routing/expo-router';

import { navigatorEnv, type Env } from '../env';

export function useNavigatorEnv(): Env {
  const router = useRouter();
  return useMemo(
    () =>
      navigatorEnv((href, params) =>
        router.push((params ? { pathname: href, params } : href) as Href),
      ),
    [router],
  );
}
