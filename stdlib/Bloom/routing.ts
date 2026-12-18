// The standard library's navigation primitives (`Navigation.bloom`) for a renderer with no navigator of its own. The DOM
// (`bloom build web`, `bloom dev web`) draws them with its navigator (`navigator.ts`, which every build resolves
// `./routing` to), and Android with the Kotlin runtime's stack; what is left here is the route table's paths and a React
// root that a test of a module reaches only through the stand-in React module (`bloom test`).

// An ES import, not `require`: a `require` resolves a package's CommonJS build, and
// Bloom's must load as the rest of the app loads it.
import { type Child, Embed } from '@oxy.so/bloom-language';

declare const require: (id: string) => unknown;

/** A route value as the compiler emits an enum case: its name, or `{ tag, …payload }`. */
export type Route = string | { readonly tag: string; readonly [label: string]: unknown };

type React = {
  createElement(type: unknown, props: unknown, ...children: unknown[]): unknown;
  createContext<T>(value: T): { Provider: unknown };
  useContext<T>(context: { Provider: unknown }): T;
};

/** How a navigator moves: what `push`, `replace` and `dismiss` call. */
export type NavigationDriver = {
  push(route: Route): void;
  replace(route: Route): void;
  back(): void;
  /** Whether `back` has somewhere to go (`canDismiss()`). */
  canGoBack?(): boolean;
};

/** The app's route table, from its `Routable` enum (written by `bloom build`). */
export type NavigationTable = {
  /** The root case (the stack's first screen, `/`). */
  readonly root: string;
  /**
   * Every case, with its associated values' labels in order (its path's parameters). An
   * Optional last value is marked `?` (`search: ["query?"]`): the path may leave it off.
   */
  readonly routes: Readonly<Record<string, readonly string[]>>;
  /** The navigator's component for the table (its stack, tabs and sheets). */
  readonly navigator: unknown;
  /** How the navigator moves. */
  readonly driver: NavigationDriver;
};

let table: NavigationTable | undefined;

/** Installs the app's route table: the generated root calls it once, at startup. */
export function registerNavigation(next: NavigationTable): void {
  table = next;
}

export function react(): React {
  return require('react') as React;
}

function installed(): NavigationTable {
  if (!table) throw new Error('Bloom: no NavigationStack is mounted');
  return table;
}

/** A case's path segment: its name in kebab-case (`trendGraph` is `trend-graph`). */
export function routeSegment(tag: string): string {
  return tag.replace(/[A-Z]/g, (c, at: number) => `${at > 0 ? '-' : ''}${c.toLowerCase()}`);
}

/** A label of the table, its Optional mark (`query?`) taken off. */
const labelName = (label: string): string => (label.endsWith('?') ? label.slice(0, -1) : label);

/**
 * A case's path: `/` for the root, `/post/42` for `post(id: "42")`, `/trend-graph` for
 * `trendGraph`; an Optional last value that is `none` is left off (`/search`).
 */
export function routePath(route: Route, routes: Pick<NavigationTable, 'root' | 'routes'>): string {
  const tag = typeof route === 'string' ? route : route.tag;
  if (tag === routes.root) return '/';
  const labels = routes.routes[tag] ?? [];
  const values = typeof route === 'string' ? [] : labels.map((label) => route[labelName(label)]);
  const last = labels[labels.length - 1];
  if (
    last?.endsWith('?') &&
    (values[values.length - 1] === undefined || values[values.length - 1] === null)
  ) {
    values.pop();
  }
  return `/${[routeSegment(tag), ...values.map((v) => encodeURIComponent(String(v)))].join('/')}`;
}

/**
 * The route a path names (`/post/42`, `post/42`, a deep link's `demo://post/42` or a web
 * URL's `https://host/post/42?x=1`), the inverse of `routePath`; `undefined` when it names
 * none. Each parameter is the string the path holds; the route's own reader types it.
 */
export function routeOfPath(
  path: string,
  routes: Pick<NavigationTable, 'root' | 'routes'>,
): { tag: string; params: Record<string, string> } | undefined {
  let rest = path;
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.exec(rest);
  if (scheme) {
    rest = rest.slice(scheme[0].length);
    // A web URL's host is not a route; a custom scheme's "host" is the route's first segment.
    if (/^https?:\/\//i.test(scheme[0])) rest = rest.slice(Math.max(0, rest.indexOf('/')));
  }
  rest = rest.replace(/[?#].*$/, '');
  const segments = rest.split('/').filter((s) => s.length > 0);
  if (segments.length === 0) return { tag: routes.root, params: {} };
  const [first, ...values] = segments as [string, ...string[]];
  const tag = Object.keys(routes.routes).find((t) => routeSegment(t) === first);
  const labels = tag === undefined ? undefined : routes.routes[tag];
  if (tag === undefined || !labels) return undefined;
  // An Optional last value may be left off; every other value is required.
  const optional = labels[labels.length - 1]?.endsWith('?') ?? false;
  if (values.length !== labels.length && !(optional && values.length === labels.length - 1))
    return undefined;
  const params: Record<string, string> = {};
  for (const [i, label] of labels.entries()) {
    if (i >= values.length) break;
    // A malformed escape (`%E0%A4%A`) names no route: the link opens nothing, it does not throw.
    try {
      params[labelName(label)] = decodeURIComponent(values[i] ?? '');
    } catch {
      return undefined;
    }
  }
  return { tag, params };
}

export function navigationHref<R>(route: R): string {
  return routePath(route as Route, installed());
}

/** A navigation's transition (`push(route, transition:)`): this renderer has one change of screen, its driver's, whatever is asked. */
export function navigationPush<R>(route: R, _transition?: unknown): void {
  installed().driver.push(route as Route);
}

/**
 * `NavigationLink(route) { … }`: the DOM and the native host draw it (an `<a href>`, a pressable that pushes). This renderer draws no link
 * of its own: a `Button` whose action is `push(route)` is its stand-in.
 */
export function navigationLink<R>(_route: R, _content: unknown, _newPanel?: boolean): never {
  throw new Error(
    'Bloom: NavigationLink is drawn by the DOM and the native host; on this renderer use a Button that calls push(route)',
  );
}

/**
 * `TabContent(of: route) { … }`: the DOM and the native host keep each tab's screen; this renderer has no tabs of its own, so the
 * route's content is drawn as it is. The export is what lets a test reach a module whose views use `TabContent`.
 */
export function navigationTabContent<R>(route: R, content: (route: R) => Child): Child {
  return content(route);
}

/**
 * Panels, Forward and go(delta) are the DOM's and the native host's: each panel has a history of its own there (`docs/panel-navigation.mdx`). The React router's one
 * stack has no Forward, and this renderer draws no panel.
 */
const notHere = (name: string): never => {
  throw new Error(
    `Bloom: ${name} is drawn by the DOM and the native host; the React router has one stack and no Forward`,
  );
};

export function navigationPanel(..._args: unknown[]): never {
  return notHere('NavigationPanel');
}

export function navigationForward(): void {
  notHere('goForward()');
}

export function navigationGo(_delta: number): void {
  notHere('go(_:)');
}

export function navigationCanGoForward(): boolean {
  return false;
}

export function navigationHistorySnapshot(): never {
  return notHere('navigationHistory()');
}

export function navigationOpenPanel<R>(_route: R): boolean {
  return false;
}

export function navigationPresent<R>(_route: R): Promise<never> {
  return notHere('present(_:)');
}

export function navigationComplete<T>(_value: T): void {
  notHere('complete(_:)');
}

export function navigationReplace<R>(route: R, _transition?: unknown): void {
  installed().driver.replace(route as Route);
}

/** expo-router's own `router`, for an app that registers no table (an expo-router app). */
function expoRouter(): { back(): void; canGoBack(): boolean } | undefined {
  try {
    return (require('expo-router') as { router?: { back(): void; canGoBack(): boolean } }).router;
  } catch {
    return undefined;
  }
}

/** Whether `dismiss()` has somewhere to go: the stack's, else expo-router's history. */
export function navigationCanGoBack(): boolean {
  if (table) return table.driver.canGoBack?.() ?? false;
  const router = expoRouter();
  if (router) return router.canGoBack();
  // Neither: no NavigationStack is mounted, said as `dismiss()` says it.
  return installed().driver.canGoBack?.() ?? false;
}

export function navigationBack(): void {
  // An app on expo-router with no table of its own: its router's back, as `router.back()`.
  if (!table) {
    const router = expoRouter();
    if (router) {
      router.back();
      return;
    }
  }
  installed().driver.back();
}

let destinations: { Provider: unknown } | undefined;

function destinationContext(): { Provider: unknown } {
  destinations ??= react().createContext<((route: Route) => Child) | undefined>(undefined);
  return destinations;
}

/** The stack's `destination`, from inside the navigator: what draws each route. */
export function useDestination(): (route: Route) => Child {
  const destination = react().useContext<((route: Route) => Child) | undefined>(
    destinationContext(),
  );
  if (!destination) throw new Error('Bloom: a route is drawn outside its NavigationStack');
  return destination;
}

function NavigationRoot(props: { destination: (route: Route) => Child }): unknown {
  const { createElement } = react();
  if (!table) throw new Error('Bloom: the app has no route table (build it with `bloom build`)');
  return createElement(
    destinationContext().Provider,
    { value: props.destination },
    createElement(table.navigator, null),
  );
}

/** `NavigationStack`'s view: the navigator, its screens drawn by `destination`. */
export function navigationRoot<R>(
  // The tab bar, the sheets and the action are the route table's here (`registerNavigation`), read
  // by the navigator it installs; the DOM's navigator reads them from these.
  _tabs: unknown,
  _sheets: unknown,
  _action: unknown,
  destination: (route: R) => Child,
  _destinations?: unknown,
  _related?: unknown,
  _beside?: unknown,
): Child {
  return Embed(
    react().createElement(NavigationRoot, { destination }) as Parameters<typeof Embed>[0],
  );
}

/**
 * A screen's view inside the window's top safe area (the status bar, the notch), as a
 * SwiftUI stack's content is: the screen draws edge to edge, its content below the bar.
 */
export function insideSafeArea(view: Child): Child {
  const padded = view as { safeAreaPadding?: (edge: string) => Child } | null | undefined;
  return typeof padded?.safeAreaPadding === 'function' ? padded.safeAreaPadding('top') : view;
}
