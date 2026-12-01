// The standard library's navigation primitives (`Navigation.bloom`): the app's route table and
// the navigator that draws it. `bloom build` writes the table from the app's `Routable` enum
// and installs one of two navigators with it:
//
// - a Bloom build (`bloom build android`): the Bloom router (`router.ts`), Bloom's own stack,
//   tabs, sheets and deep links over react-native-screens, with no Expo underneath;
// - the Expo path (the web, `--with-expo`): expo-router's file routes (`routing-expo.ts`),
//   which `bloom` writes under `.bloom/build/app/`.
//
// This file names neither: Metro bundles every `require` it sees, so the navigator a build
// does not use never reaches its bundle.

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
  /**
   * The cases with an `@path`, by name: its template (`profile: "@{username}/{tab}"`). Every
   * other case's path is its kebab name and then each value.
   */
  readonly paths?: Readonly<Record<string, string>>;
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

/**
 * A case's path segment: its name in kebab-case, a run of capitals one word (`trendGraph` is
 * `trend-graph`, `openURL` is `open-url`, `URLPreview` is `url-preview`).
 */
export function routeSegment(tag: string): string {
  return tag
    .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
    .replace(/([A-Z])([A-Z][a-z])/g, '$1-$2')
    .toLowerCase();
}

/** The table a path is read with: its root, each case's labels and the `@path` templates. */
type Paths = Pick<NavigationTable, 'root' | 'routes' | 'paths'>;

/** One segment of a template: literal text, or a value with literal text around it. */
type TemplateSegment = {
  readonly prefix: string;
  readonly label?: string;
  readonly suffix: string;
};

/** A case's template, as segments: its `@path`, else its kebab name and each value. */
function templateOf(tag: string, routes: Paths): readonly TemplateSegment[] {
  const written = routes.paths?.[tag];
  if (written === undefined) {
    const labels = routes.routes[tag] ?? [];
    return [
      { prefix: routeSegment(tag), suffix: '' },
      ...labels.map((label) => ({ prefix: '', label: labelName(label), suffix: '' })),
    ];
  }
  return written.split('/').map((part) => {
    const value = /^([^{}]*)\{([A-Za-z_][A-Za-z0-9_]*)\}([^{}]*)$/.exec(part);
    return value
      ? { prefix: value[1] ?? '', label: value[2], suffix: value[3] ?? '' }
      : { prefix: part, suffix: '' };
  });
}

/** A label of the table, its Optional mark (`query?`) taken off. */
const labelName = (label: string): string => (label.endsWith('?') ? label.slice(0, -1) : label);

/**
 * A case's path: `/` for the root, `/post/42` for `post(id: "42")`, `/trend-graph` for
 * `trendGraph`; an Optional last value that is `none` is left off (`/search`).
 */
export function routePath(route: Route, routes: Paths): string {
  const tag = typeof route === 'string' ? route : route.tag;
  if (tag === routes.root) return '/';
  const segments = [...templateOf(tag, routes)];
  const labels = routes.routes[tag] ?? [];
  const value = (label: string): unknown => (typeof route === 'string' ? undefined : route[label]);
  const last = labels[labels.length - 1];
  // An Optional last value that is `none`: its segment (the last, alone) is left off.
  if (last?.endsWith('?')) {
    const absent = value(labelName(last));
    if (absent === undefined || absent === null) segments.pop();
  }
  const parts = segments.map((s) =>
    s.label === undefined
      ? s.prefix
      : `${s.prefix}${encodeURIComponent(String(value(s.label)))}${s.suffix}`,
  );
  return `/${parts.join('/')}`;
}

/** The values `segments` read from a path's `parts`, or `undefined` when they do not match it. */
function matchTemplate(
  segments: readonly TemplateSegment[],
  parts: readonly string[],
): Record<string, string> | undefined {
  if (segments.length !== parts.length) return undefined;
  const params: Record<string, string> = {};
  for (const [i, s] of segments.entries()) {
    const part = parts[i] ?? '';
    if (s.label === undefined) {
      if (part !== s.prefix) return undefined;
      continue;
    }
    if (
      part.length <= s.prefix.length + s.suffix.length ||
      !part.startsWith(s.prefix) ||
      !part.endsWith(s.suffix)
    )
      return undefined;
    // A malformed escape (`%E0%A4%A`) names no route: the link opens nothing, it does not throw.
    try {
      params[s.label] = decodeURIComponent(
        part.slice(s.prefix.length, part.length - s.suffix.length),
      );
    } catch {
      return undefined;
    }
  }
  return params;
}

/** How much literal text `segments` hold: of two templates that match a path, the more wins. */
function literalWeight(segments: readonly TemplateSegment[]): number {
  return segments.reduce(
    (sum, s) => sum + (s.label === undefined ? 1000 : 0) + s.prefix.length + s.suffix.length,
    0,
  );
}

/**
 * The route a path names (`/post/42`, `post/42`, a deep link's `demo://post/42` or a web
 * URL's `https://host/post/42?x=1`), the inverse of `routePath`; `undefined` when it names
 * none. Each parameter is the string the path holds; the route's own reader types it.
 */
export function routeOfPath(
  path: string,
  routes: Paths,
): { tag: string; params: Record<string, string> } | undefined {
  let rest = path;
  const scheme = /^[a-z][a-z0-9+.-]*:\/\//i.exec(rest);
  if (scheme) {
    rest = rest.slice(scheme[0].length);
    // A web URL's host is not a route; a custom scheme's "host" is the route's first segment.
    if (/^https?:\/\//i.test(scheme[0])) rest = rest.slice(Math.max(0, rest.indexOf('/')));
  }
  rest = rest.replace(/[?#].*$/, '');
  const parts = rest.split('/').filter((s) => s.length > 0);
  if (parts.length === 0) return { tag: routes.root, params: {} };
  // Every case's template that matches, the one with the most literal text first (a static
  // segment outranks a value, as expo-router ranks its files); the first declared on a tie.
  let best: { tag: string; params: Record<string, string>; weight: number } | undefined;
  for (const [tag, labels] of Object.entries(routes.routes)) {
    const segments = templateOf(tag, routes);
    // An Optional last value may be left off; every other value is required.
    const optional = labels[labels.length - 1]?.endsWith('?') ?? false;
    const candidates = optional ? [segments, segments.slice(0, -1)] : [segments];
    for (const candidate of candidates) {
      const params = matchTemplate(candidate, parts);
      if (params === undefined) continue;
      const weight = literalWeight(candidate);
      if (best === undefined || weight > best.weight) best = { tag, params, weight };
    }
  }
  return best && { tag: best.tag, params: best.params };
}

export function navigationHref<R>(route: R): string {
  return routePath(route as Route, installed());
}

export function navigationPush<R>(route: R): void {
  installed().driver.push(route as Route);
}

export function navigationReplace<R>(route: R): void {
  installed().driver.replace(route as Route);
}

export function navigationBack(): void {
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
export function navigationRoot<R>(destination: (route: R) => Child): Child {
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
