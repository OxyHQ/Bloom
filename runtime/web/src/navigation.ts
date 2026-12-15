// `navigate(…)` as a value (§9): a place to go that a press modifier takes like a handler, and that
// goes there when called (`navigate("/t/[name]", name: term)()`). The React path's `Navigation`
// (`node.ts`) is this one; the DOM's `$navigate` (`navigate.ts`) goes through `navigateTo` too. The
// DOM runtime carries its own copy of these files (the compiler embeds `src/dom/`), so the app's
// router is kept on `globalThis` under one registered symbol, which every copy reads.
import { routeHref } from './navigate';

/** Only an in-app stack move requested by the current menu choice waits for its exit.
 * The action itself keeps the click's user activation (share, clipboard, external links). */
export let onMenuExit: ((move: () => void) => void) | undefined;

export function choosingMenuItem(run: () => void, afterClose: typeof onMenuExit): void {
  const previous = onMenuExit;
  onMenuExit = afterClose;
  try {
    run();
  } finally {
    onMenuExit = previous;
  }
}

/** How a place is gone to: `replace`, in place of the screen in front (`router.replace`). */
export interface NavigateOptions {
  readonly replace?: boolean;
}

/** Where a place goes: the route's path (`/p/[id]`), the values that fill it, and how. */
export type Navigate = (
  href: string,
  params: Readonly<Record<string, string | number>> | undefined,
  options?: NavigateOptions,
) => void;

const ROUTER = Symbol.for('@oxy.so/bloom-language/navigator');

interface RouterSlot {
  navigate?: Navigate;
}

function slot(): RouterSlot {
  const scope = globalThis as { [ROUTER]?: RouterSlot };
  let held = scope[ROUTER];
  if (held === undefined) {
    held = {};
    scope[ROUTER] = held;
  }
  return held;
}

/**
 * Sets the app's router, which a called `navigate(…)` goes through before the renderer's own
 * (expo-router's on React, the location on the DOM): a page hosting DOM views under its own router
 * sets it once. Returns the one it replaces, so a host can put it back.
 */
export function setNavigator(navigate: Navigate | undefined): Navigate | undefined {
  const held = slot();
  const previous = held.navigate;
  held.navigate = navigate;
  return previous;
}

/**
 * Goes to `href` now: through the view's own router (`router`: a React view's `useNavigator()`),
 * else the router an app set (`setNavigator`), else the renderer's own (`through`: expo-router's
 * on React), else the browser's location.
 */
export function navigateTo(
  href: string,
  params: Readonly<Record<string, string | number>> | undefined,
  options?: NavigateOptions,
  through?: Navigate,
  router?: Navigate,
): void {
  const navigate = router ?? slot().navigate ?? through;
  if (navigate !== undefined) {
    navigate(href, params, options);
    return;
  }
  const location = (
    globalThis as { location?: { assign(url: string): void; replace(url: string): void } }
  ).location;
  if (location !== undefined) {
    const placed = routeHref(href, params);
    // Under a subpath the app is served from (`--base`), an address of the app is under it.
    const base = (globalThis as { __bloomApp?: { base?: string } }).__bloomApp?.base ?? '/';
    const url =
      base !== '/' && placed.startsWith('/') && !placed.startsWith('//')
        ? `${base.replace(/\/$/, '')}${placed}`
        : placed;
    if (options?.replace) location.replace(url);
    else location.assign(url);
  } else
    console.warn(
      `[Bloom language] navigate('${href}') was called with no router to go through: it goes nowhere.`,
    );
}

/**
 * A place to go, as data: what `navigate(href, params)` returns. It is a function, so it goes
 * there when called (`navigate(…)()`); a press modifier given one goes through the navigator the
 * view is drawn under instead (a deck panel's own, on the web). Still `instanceof Navigation`.
 */
export interface Navigation {
  // biome-ignore lint/style/useShorthandFunctionType: it merges with the class below, which a type alias cannot
  (): void;
  // Its fields are declared here, not as `declare` class fields: the package's Babel build (bob,
  // with the Flow preset) refuses those (the bundle-weight job's build failed on them).
  readonly href: string;
  readonly params: Readonly<Record<string, string | number>> | undefined;
  readonly options: NavigateOptions | undefined;
}
// biome-ignore lint/suspicious/noUnsafeDeclarationMerging: the call signature is the constructor's returned function's
export class Navigation {
  /**
   * `through`: the renderer's router, when the app set none (`setNavigator`). `router`: the view's
   * own, before both (a React view's `useNavigator()`, its panel's on the web).
   */
  constructor(
    href: string,
    params: Readonly<Record<string, string | number>> | undefined,
    options?: NavigateOptions,
    through?: Navigate,
    router?: Navigate,
  ) {
    const go = function navigation(): void {
      navigateTo(href, params, options, through, router);
    };
    Object.setPrototypeOf(go, new.target.prototype);
    Object.defineProperty(go, 'href', { value: href, enumerable: true });
    Object.defineProperty(go, 'params', { value: params, enumerable: true });
    Object.defineProperty(go, 'options', { value: options, enumerable: true });
    // biome-ignore lint/correctness/noConstructorReturn: a Navigation is the function that goes there
    return go as unknown as Navigation;
  }
}
// A Navigation is a function: `call`, `apply` and `bind` stay its own.
Object.setPrototypeOf(Navigation.prototype, Function.prototype);

/**
 * The page's own router for a link to an address of the app (`navigator.ts` sets it once a stack is on the page): a plain click
 * on an `<a href>` of this origin whose path the app has a route for moves the stack, as a `NavigationLink` does, in place of the
 * browser's loading the page again. False when it did not take the click (another origin, a path no route names, no stack).
 */
type LinkFollower = (event: MouseEvent, link: Element) => boolean;

interface FollowerSlot {
  follow?: LinkFollower;
}

const FOLLOWER = Symbol.for('@oxy.so/bloom-language/link-follower');

function followerSlot(): FollowerSlot {
  const scope = globalThis as { [FOLLOWER]?: FollowerSlot };
  scope[FOLLOWER] ??= {};
  return scope[FOLLOWER];
}

/** Sets the page's link follower (the navigator's). */
export function setLinkFollower(follow: LinkFollower | undefined): void {
  followerSlot().follow = follow;
}

/** A click on `link`: the app's router takes it when it is a plain click on an address of the app (and prevents the browser's). */
export function followAppLink(event: MouseEvent, link: Element): boolean {
  return followerSlot().follow?.(event, link) ?? false;
}
