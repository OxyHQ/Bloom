// The standard library's navigator on the DOM (`NavigationStack`, `push`, `replace`, `dismiss`: its
// `./routing`), as `Navigation.bloom` names it: the app's routes are the cases of its `Routable` enum,
// the stack is the screens drawn one over the other (the front one is the page), and the browser's
// history is the stack's, so the back button, a reload and a link to `/c/42` all land on a screen.
//
// The DOM build gives the entry the route table (`installRoutes`, from the enum), as the Android build
// gives its router its own. A route is the value the compiler emits for a case: `{ kind: "detail", id }`.
import { bind, el, insert, type Node } from './core';
import {
  matchSlots,
  type Params,
  parsePattern,
  pathOf,
  rank,
  type Slot,
  valueCount,
} from './route-pattern';
import { barTab, BottomBar, FAB, type TabBadgeValue } from './bottom-bar';
import { Icon, type BloomElement } from './nodes';
import { $derive, $r, $signal, effect, onCleanup, untrack, type Value } from './reactive';
import { enterScrollEntry, leaveScroll, saveScroll } from './scroll-restoration';

/** A route as the DOM emits a case: its name as `kind`, its associated values by label. */
export type Route = { readonly kind: string; readonly [label: string]: unknown };

/** The app's routes: the root case, each case's associated values in order, and the tab bar's pages. */
export interface RouteTable {
  readonly root: string;
  /** Cases that live at an address of their own (`gemie: "/@:handle"`, their `@route`): `:label` is that value, the rest is as written. */
  readonly paths?: Readonly<Record<string, string>>;
  readonly routes: Readonly<Record<string, Params>>;
  readonly tabs: readonly {
    readonly case: string;
    readonly title: string;
    readonly icon: string;
  }[];
}

/** A tab or the bar's action as the app writes it: `Tab(route:, title:, icon:)`. */
export interface TabValue {
  readonly route: Route;
  readonly title: string;
  readonly icon: string;
  /** `.badge(.dot)`: a mark on the tab that something new is there. */
  readonly marker?: TabBadgeValue | null;
}

/** An icon's glyph paths by name: the outline, and the filled one a selected tab draws. */
export type TabGlyphs = Readonly<Record<string, readonly [string, string?]>>;

let table: RouteTable | undefined;
let glyphs: TabGlyphs = {};

/**
 * Installs the app's route table (and the glyphs of the icons its tabs name, which the build imports
 * from Bloom's set): the generated entry calls it once, before it mounts.
 */
export function installRoutes(next: RouteTable, icons: TabGlyphs = {}): void {
  table = next;
  glyphs = icons;
}

function installed(): RouteTable {
  if (!table) throw new Error('Bloom: the route table of the NavigationStack was not installed');
  return table;
}

/** A case's path segment: its name in kebab-case (`trendGraph` is `trend-graph`). */
export function routeSegment(name: string): string {
  return name.replace(/[A-Z]/g, (c, at: number) => `${at > 0 ? '-' : ''}${c.toLowerCase()}`);
}

/** What the page is served under (`--base`): `/`, or `/app/`. The build writes it where `Bundle.main` reads the app's version. */
function webBase(): string {
  const base = (globalThis as { __bloomApp?: { base?: string } }).__bloomApp?.base ?? '/';
  return base.endsWith('/') ? base : `${base}/`;
}

/** An address of the page as the app's routes name it: without the base. */
function withoutBase(path: string): string {
  const base = webBase();
  if (base === '/') return path;
  if (path === base.slice(0, -1)) return '/';
  return path.startsWith(base) ? `/${path.slice(base.length)}` : path;
}

/** The route kind of the screen an address that names none of the app's draws. */
const NOT_FOUND = '$notFound';

/** `/` for the root, `/c/42` for `c(id: "42")`; an Optional last value that is `none` is left off. Under the page's base. */
export function routePath(route: Route): string {
  const path = routePathInApp(route);
  const base = webBase();
  return base === '/' || route.kind === NOT_FOUND ? path : `${base.slice(0, -1)}${path}`;
}

/** A case's slots: its own address, else its name and its values (`/c/:id`). */
function slotsOf(kind: string): Slot[] {
  const own = installed().paths?.[kind];
  if (own !== undefined) return parsePattern(own);
  const params = installed().routes[kind] ?? [];
  return [
    { prefix: routeSegment(kind) },
    ...params.map(({ label }) => ({ prefix: '', param: label })),
  ];
}

function routePathInApp(route: Route): string {
  // The address of a page that is not found stays what was typed.
  if (route.kind === NOT_FOUND) return String(route.path ?? '/');
  const { root } = installed();
  const params = installed().routes[route.kind] ?? [];
  const values = params.map(({ label }) => route[label]);
  while (values.length > 0 && values[values.length - 1] === undefined) values.pop();
  if (route.kind === root && values.length === 0) return '/';
  return pathOf(slotsOf(route.kind), route);
}

/** The route a path names (`/c/42`, `/@pepe`), or `undefined` when it names none of the app's. */
export function routeOfPath(path: string): Route | undefined {
  const { root, routes } = installed();
  const segments = path.split('/').filter((s) => s !== '');
  if (segments.length === 0) return { kind: root };
  const tried = Object.keys(routes)
    .map((kind, index) => ({ kind, index, slots: slotsOf(kind) }))
    .sort(
      (a, b) =>
        rank(a.slots) - rank(b.slots) ||
        valueCount(a.slots) - valueCount(b.slots) ||
        a.index - b.index,
    );
  for (const { kind, slots } of tried) {
    const named = matchSlots(kind, slots, segments, routes[kind] ?? []);
    if (named) return named as Route;
  }
  return undefined;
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

/**
 * A route as the program holds it. An enum whose cases hold no values is a union of their names (`"detail"`) in
 * what the compiler emits, and one with any is a tagged value (`{ kind: "detail", id }`); the navigator keeps
 * every route as the second and gives the program the form its enum has.
 */
function asRoute(route: unknown): Route {
  if (typeof route === 'string') return { kind: route };
  // A route a library view took as a `Routable` (it knows no enum of the app's) is the compiler's existential box, `{ self, w }`: the route is its `self`.
  const boxed = route as { self?: unknown; w?: unknown } | null;
  if (boxed && typeof boxed === 'object' && 'self' in boxed && 'w' in boxed)
    return asRoute(boxed.self);
  return route as Route;
}

/** Whether the app's route enum is a union of names: no case holds a value. */
function plainRoutes(): boolean {
  return Object.values(installed().routes).every((params) => params.length === 0);
}

/** The stack the browser's history entry holds, or the one its address names. */
function stackAt(state: unknown): readonly Route[] {
  const held = (state as { bloomStack?: readonly Route[] } | null)?.bloomStack;
  if (held && held.length > 0) return held;
  const { root } = installed();
  const path = globalThis.location?.pathname ?? '/';
  const named = routeOfPath(withoutBase(path));
  // An address the app has no screen for is a screen that says so, over the root: never a blank page.
  if (!named)
    return [{ kind: root }, { kind: NOT_FOUND, path: path + (globalThis.location?.search ?? '') }];
  if (named.kind === root) return [{ kind: root }];
  // A tab's page is the stack's one screen; any other screen opens over the root.
  return table?.tabs.some((tab) => tab.case === named.kind) ? [named] : [{ kind: root }, named];
}

export function navigationPush<R>(route: R): void {
  const navigator = front();
  const next = [...navigator.stack(), asRoute(route)];
  // The screen under it keeps where its keyed scrollers were (`.restorationKey`), in its own history entry.
  leaveScroll();
  globalThis.history?.pushState({ bloomStack: next }, '', routePath(asRoute(route)));
  enterScrollEntry();
  navigator.set(next);
}

export function navigationReplace<R>(route: R): void {
  const navigator = front();
  const next = [...navigator.stack().slice(0, -1), asRoute(route)];
  globalThis.history?.replaceState({ bloomStack: next }, '', routePath(asRoute(route)));
  // A replaced screen is a new one: an entry of its own, with nothing saved.
  enterScrollEntry();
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
  return routePath(asRoute(route));
}

/**
 * `NavigationLink(route) { content }`: a real link. An `<a>` whose `href` is the route's address (under the page's base), so the keyboard reaches
 * it (Tab, Enter), the browser opens it in a new tab on a middle click or ⌘/Ctrl/Shift-click and shows its address on hover; a plain click is the
 * stack's push (the history's `pushState`, no reload). A click the browser should handle (another button, a modifier, a `target`) is left alone.
 * Its look is a button's: a focus ring, and a small press scale and fade (`.bl-nav-link`).
 */
export function navigationLink<R>(route: Value<R>, content: Node): Node {
  const link: BloomElement = el('a', 'bl-nav-link');
  let held!: R;
  bind(route, (value) => {
    held = value;
    link.setAttribute('href', navigationHref(value));
  });
  insert(link, content);
  link.addEventListener('click', (event) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      (link.getAttribute('target') ?? '_self') !== '_self'
    )
      return;
    event.preventDefault();
    navigationPush(held);
  });
  return link;
}

/**
 * The stack: the front screen is drawn by `destination`, and drawn again only when the stack's front route
 * changes. A screen pushed over another gets Back in its top toolbar (its `.title` made one) unless it
 * has its own (`.onBack`). With `tabs`, the stack's first screen is a tab's page, with the tab bar
 * (and `action`, the bar's button) under it; a pushed screen covers the bar, as it does on Android.
 * `sheets` are pushed like any route: the DOM has no sheet presentation of a route yet.
 */
export function navigationRoot<R>(
  tabs: readonly TabValue[],
  _sheets: readonly R[],
  action: TabValue | undefined,
  destination: (route: R) => Node,
): Node {
  tabs = tabs.map((tab) => ({ ...tab, route: asRoute(tab.route) }));
  action = action && { ...action, route: asRoute(action.route) };
  const [stack, setStack] = $signal<readonly Route[]>(stackAt(globalThis.history?.state));
  // The state kept as it is but for the stack: a reload keeps the entry's id and where its scrollers were (`scroll-restoration.ts`).
  globalThis.history?.replaceState(
    { ...(globalThis.history.state as object | null), bloomStack: stack() },
    '',
    routePath(stack()[stack().length - 1]!),
  );
  enterScrollEntry();
  const navigator: Navigator = { stack, set: setStack };
  const previous = current;
  current = navigator;
  const follow = (event: PopStateEvent) => {
    // Back or Forward: the screen it leaves from is saved before it goes (its entry's state can no longer be written), and the
    // one it comes to reads what its entry holds when its scrollers are drawn.
    saveScroll();
    enterScrollEntry();
    setStack(stackAt(event.state));
  };
  globalThis.addEventListener?.('popstate', follow);
  onCleanup(() => {
    globalThis.removeEventListener?.('popstate', follow);
    current = previous;
  });
  const host: BloomElement = el('div', 'bl-navigation-stack');
  // Whether the screen in front takes the tab bar's place (`.replacesBottomBar()`): the bar steps aside while it is.
  const [replaced, setReplaced] = $signal(false);
  const replacing = (screen: Node) =>
    setReplaced(screen instanceof HTMLElement && screen.hasAttribute('data-replaces-bottom-bar'));
  // What changes the screen: the front route and how deep it is.
  const key = $derive(() => `${stack().length}:${JSON.stringify(stack()[stack().length - 1])}`);
  const screens = el('div', 'bl-navigation-screens');
  insert(
    screens,
    $r(() => {
      key();
      return untrack(() => {
        const routes = stack();
        const front = routes[routes.length - 1]!;
        const screen =
          front.kind === NOT_FOUND
            ? notFoundScreen(String(front.path ?? ''))
            : destination((plainRoutes() ? front.kind : front) as R);
        if (routes.length > 1) giveBack(screen);
        replacing(screen);
        return screen;
      });
    }),
  );
  host.appendChild(screens);
  if (tabs.length > 0) {
    const bar = tabBar(tabs, action);
    host.classList.add('bl-navigation-tabs');
    effect(() => {
      bar.hidden = stack().length > 1 || replaced();
    });
    host.appendChild(bar);
  }
  return host;
}

/** The screen of an address the app has no route for: what it is, and the way back to the root. */
function notFoundScreen(path: string): Node {
  const screen = el('div', 'bl-not-found');
  screen.setAttribute('role', 'main');
  const title = el('h1', 'bl-not-found-title');
  title.textContent = 'Page not found';
  const text = el('p', 'bl-not-found-text');
  text.textContent = path;
  const home = el('a', 'bl-not-found-home');
  home.setAttribute('href', webBase());
  home.textContent = 'Go to the start';
  home.addEventListener('click', (event) => {
    event.preventDefault();
    const { root } = installed();
    navigationReplace(plainRoutes() ? root : { kind: root });
  });
  screen.append(title, text, home);
  return screen;
}

/** The tab bar: a tab is the stack's one screen, so choosing it replaces the page (and the address). */
function tabBar(tabs: readonly TabValue[], action: TabValue | undefined): BloomElement {
  const icon = (name: string) => glyphs[name] ?? glyphs.info ?? ['', undefined];
  const bar = BottomBar(
    ...tabs.map((tab) => {
      const [line, filled] = icon(tab.icon);
      return barTab(tab.title, tab.route.kind, line, filled ?? line, tab.marker);
    }),
  );
  const navigator = front();
  (bar.$own?.selection as (binding: unknown) => void)([
    $derive(() => navigator.stack()[0]?.kind ?? ''),
    (kind: string) => {
      const route = tabs.find((tab) => tab.route.kind === kind)?.route;
      if (!route) return;
      const next = [route];
      globalThis.history?.replaceState({ bloomStack: next }, '', routePath(route));
      enterScrollEntry();
      navigator.set(next);
    },
  ]);
  if (action) {
    const [line] = icon(action.icon);
    const button = FAB(Icon(line));
    button.setAttribute('aria-label', action.title);
    button.addEventListener('click', () => navigationPush(action.route));
    (bar.$own?.action as (content: Node) => void)(button);
  }
  return bar;
}

/** Back in the top toolbar of a screen pushed over another, unless the screen drew its own. */
function giveBack(screen: Node): void {
  if (!(screen instanceof HTMLElement) || !screen.classList.contains('bl-top-toolbar-screen'))
    return;
  const toolbar = screen.querySelector<BloomElement>(':scope > .bl-top-toolbar');
  if (
    !toolbar ||
    toolbar.querySelector('.bl-top-toolbar-back') ||
    screen.hasAttribute('data-no-back')
  )
    return;
  (toolbar.$own?.onBack as ((action: () => void) => void) | undefined)?.(navigationBack);
}
