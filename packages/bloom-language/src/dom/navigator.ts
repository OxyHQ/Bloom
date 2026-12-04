// The standard library's navigator on the DOM (`NavigationStack`, `push`, `replace`, `dismiss`: its
// `./routing`), as `Navigation.bloom` names it: the app's routes are the cases of its `Routable` enum,
// the stack is the screens drawn one over the other (the front one is the page), and the browser's
// history is the stack's, so the back button, a reload and a link to `/c/42` all land on a screen.
//
// The DOM build gives the entry the route table (`installRoutes`, from the enum), as the Android build
// gives its router its own. A route is the value the compiler emits for a case: `{ kind: "detail", id }`.
import { el, insert, type Node } from './core';
import type { BloomElement } from './nodes';
import { $derive, $r, $signal, onCleanup, untrack } from './reactive';

/** A route as the DOM emits a case: its name as `kind`, its associated values by label. */
export type Route = { readonly kind: string; readonly [label: string]: unknown };

/** The app's routes: the root case, each case's associated values in order, and the tab bar's pages. */
export interface RouteTable {
  readonly root: string;
  readonly routes: Readonly<
    Record<string, readonly { readonly label: string; readonly type: string }[]>
  >;
  readonly tabs: readonly { readonly case: string; readonly title: string; readonly icon: string }[];
}

let table: RouteTable | undefined;

/** Installs the app's route table: the generated entry calls it once, before it mounts. */
export function installRoutes(next: RouteTable): void {
  table = next;
}

function installed(): RouteTable {
  if (!table) throw new Error('Bloom: the route table of the NavigationStack was not installed');
  return table;
}

/** A case's path segment: its name in kebab-case (`trendGraph` is `trend-graph`). */
export function routeSegment(name: string): string {
  return name.replace(/[A-Z]/g, (c, at: number) => `${at > 0 ? '-' : ''}${c.toLowerCase()}`);
}

/** `/` for the root, `/c/42` for `c(id: "42")`; an Optional last value that is `none` is left off. */
export function routePath(route: Route): string {
  const { root } = installed();
  const params = installed().routes[route.kind] ?? [];
  const values = params.map(({ label }) => route[label]);
  while (values.length > 0 && values[values.length - 1] === undefined) values.pop();
  if (route.kind === root && values.length === 0) return '/';
  return `/${[routeSegment(route.kind), ...values.map((v) => encodeURIComponent(String(v)))].join('/')}`;
}

/** The route a path names (`/c/42`), or `undefined` when it names none of the app's. */
export function routeOfPath(path: string): Route | undefined {
  const { root, routes } = installed();
  const segments = path.split('/').filter((s) => s !== '');
  if (segments.length === 0) return { kind: root };
  const [name, ...rest] = segments as [string, ...string[]];
  const kind = Object.keys(routes).find((c) => routeSegment(c) === name);
  if (kind === undefined) return undefined;
  const params = routes[kind] as readonly { label: string; type: string }[];
  const required = params.filter((p, i) => !(i === params.length - 1 && p.type.endsWith('?'))).length;
  if (rest.length < required || rest.length > params.length) return undefined;
  const route: Record<string, unknown> = { kind };
  params.forEach(({ label, type }, index) => {
    const raw = rest[index];
    if (raw === undefined) return;
    const text = decodeURIComponent(raw);
    const base = type.replace(/\?$/, '');
    route[label] =
      base === 'Int' || base === 'Double' || base === 'Float'
        ? Number(text)
        : base === 'Bool'
          ? text === 'true'
          : text;
  });
  return route as Route;
}

interface Navigator {
  stack(): readonly Route[];
  set(next: readonly Route[]): void;
}

let current: Navigator | undefined;

function front(): Navigator {
  if (!current) throw new Error('Bloom: no NavigationStack is mounted');
  return current;
}

/** The stack the browser's history entry holds, or the one its address names. */
function stackAt(state: unknown): readonly Route[] {
  const held = (state as { bloomStack?: readonly Route[] } | null)?.bloomStack;
  if (held && held.length > 0) return held;
  const { root } = installed();
  const named = routeOfPath(globalThis.location?.pathname ?? '/');
  return named && named.kind !== root ? [{ kind: root }, named] : [{ kind: root }];
}

export function navigationPush<R>(route: R): void {
  const navigator = front();
  const next = [...navigator.stack(), route as Route];
  globalThis.history?.pushState({ bloomStack: next }, '', routePath(route as Route));
  navigator.set(next);
}

export function navigationReplace<R>(route: R): void {
  const navigator = front();
  const next = [...navigator.stack().slice(0, -1), route as Route];
  globalThis.history?.replaceState({ bloomStack: next }, '', routePath(route as Route));
  navigator.set(next);
}

/** Back to the screen under this one: the browser's own back, which `popstate` follows. */
export function navigationBack(): void {
  const navigator = front();
  if (navigator.stack().length > 1) globalThis.history?.back();
}

export function navigationCanGoBack(): boolean {
  return (current?.stack().length ?? 0) > 1;
}

export function navigationHref<R>(route: R): string {
  return routePath(route as Route);
}

/**
 * The stack: the front screen is drawn by `destination`, and drawn again only when the stack's front route
 * changes. A screen pushed over another gets Back in its top toolbar (its `.title` made one) unless it
 * has its own (`.onBack`).
 */
export function navigationRoot<R>(destination: (route: R) => Node): Node {
  const [stack, setStack] = $signal<readonly Route[]>(stackAt(globalThis.history?.state));
  globalThis.history?.replaceState({ bloomStack: stack() }, '', routePath(stack()[stack().length - 1]!));
  const navigator: Navigator = { stack, set: setStack };
  const previous = current;
  current = navigator;
  const follow = (event: PopStateEvent) => setStack(stackAt(event.state));
  globalThis.addEventListener?.('popstate', follow);
  onCleanup(() => {
    globalThis.removeEventListener?.('popstate', follow);
    current = previous;
  });
  const host: BloomElement = el('div', 'bl-navigation-stack');
  // What changes the screen: the front route and how deep it is.
  const key = $derive(() => `${stack().length}:${JSON.stringify(stack()[stack().length - 1])}`);
  insert(
    host,
    $r(() => {
      key();
      return untrack(() => {
        const routes = stack();
        const screen = destination(routes[routes.length - 1] as R);
        if (routes.length > 1) giveBack(screen);
        return screen;
      });
    }),
  );
  return host;
}

/** Back in the top toolbar of a screen pushed over another, unless the screen drew its own. */
function giveBack(screen: Node): void {
  if (!(screen instanceof HTMLElement) || !screen.classList.contains('bl-top-toolbar-screen')) return;
  const toolbar = screen.querySelector<BloomElement>(':scope > .bl-top-toolbar');
  if (!toolbar || toolbar.querySelector('.bl-top-toolbar-back')) return;
  (toolbar.$own?.onBack as ((action: () => void) => void) | undefined)?.(navigationBack);
}
