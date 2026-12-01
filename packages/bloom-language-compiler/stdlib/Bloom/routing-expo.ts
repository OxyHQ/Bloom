// `NavigationStack` on the Expo path (the web, `--with-expo`): expo-router's file routes, drawn
// by the language's router (`@oxy.so/bloom-language/router`). `bloom build` writes the route
// files from the app's `Routable` enum (`.bloom/build/app/`); they call `routeScreen` here, and
// the root layout installs `expoDriver`. A Bloom build never bundles this file: its navigator
// is the Bloom router (`router.ts`).

import { type Child, Embed } from '@oxy.so/bloom-language';

import {
  insideSafeArea,
  type NavigationDriver,
  type NavigationTable,
  type Route,
  react,
  routePath,
  useDestination,
} from './routing';

declare const require: (id: string) => unknown;

type ExpoRouter = {
  router: {
    push(href: string): void;
    replace(href: string): void;
    back(): void;
    canGoBack(): boolean;
  };
  useLocalSearchParams(): Readonly<Record<string, string | readonly string[] | undefined>>;
  /** expo-router's not-found screen. */
  Unmatched: unknown;
};

function expoRouter(): ExpoRouter {
  return require('expo-router') as ExpoRouter;
}

/** expo-router's moves, by the path each route's file has. */
export function expoDriver(
  routes: Pick<NavigationTable, 'root' | 'routes' | 'paths' | 'values'>,
): NavigationDriver {
  return {
    push: (route) => expoRouter().router.push(routePath(route, routes)),
    replace: (route) => expoRouter().router.replace(routePath(route, routes)),
    back: () => {
      const { router } = expoRouter();
      if (router.canGoBack()) router.back();
    },
  };
}

/**
 * A route file's screen body: the route its URL names (`route` builds the case from the
 * URL's parameters, typed by the generated file), drawn by the stack's `destination`.
 * `affixes`: the literal text around a value its path holds with some (`@path("@{username}")`
 * is the file `[username]`, `{ username: ["@", ""] }`): the file checks and strips it, and a URL
 * without it is not this route (expo-router's not-found screen). `fixed`: the enumerated values a
 * file is one of (`[username]/followers.js` is `{ list: "followers" }`).
 */
export function routeScreen(
  route: (params: Readonly<Record<string, string>>) => Route,
  affixes?: Readonly<Record<string, readonly [string, string]>>,
  fixed?: Readonly<Record<string, string>>,
): () => Child {
  // biome-ignore lint/correctness/noComponentHookFactories: one route component per route file, as screen() itself
  return function RouteScreen(): Child {
    const expo = expoRouter();
    const raw = expo.useLocalSearchParams();
    const destination = useDestination();
    const params: Record<string, string> = {};
    for (const [key, value] of Object.entries(raw)) {
      const first = Array.isArray(value) ? value[0] : value;
      if (typeof first === 'string') params[key] = first;
    }
    Object.assign(params, fixed);
    for (const [label, [prefix, suffix]] of Object.entries(affixes ?? {})) {
      const value = params[label];
      if (value === undefined) continue;
      if (
        value.length <= prefix.length + suffix.length ||
        !value.startsWith(prefix) ||
        !value.endsWith(suffix)
      ) {
        return Embed(react().createElement(expo.Unmatched) as Parameters<typeof Embed>[0]);
      }
      params[label] = value.slice(prefix.length, value.length - suffix.length);
    }
    return insideSafeArea(destination(route(params)));
  };
}
