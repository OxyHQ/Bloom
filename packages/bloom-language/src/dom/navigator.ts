// The standard library's navigator on the DOM (`NavigationStack`, `push`, `replace`, `dismiss`: its
// `./routing`), as `Navigation.bloom` names it: the app's routes are the cases of its `Routable` enum,
// the stack is the screens drawn one over the other (the front one is the page), and the browser's
// history is the stack's, so the back button, a reload and a link to `/c/42` all land on a screen.
//
// The DOM build gives the entry the route table (`installRoutes`, from the enum), as the Android build
// gives its router its own. A route is the value the compiler emits for a case: `{ kind: "detail", id }`.
import { el, insert, type Node } from './core';
import { $provide, environmentValues } from './environment';
import { scrollPlaces } from './scroll-restoration';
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
import { $derive, $r, $signal, $v, context, effect, type Getter, onCleanup, untrack } from './reactive';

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
  /** A panel's stack (`PanelHistory`): the page's history is not its own. */
  readonly panel?: boolean;
  stack(): readonly Route[];
  set(next: readonly Route[]): void;
  /** The screen in front is about to be left: keep where it was scrolled to (`scroll-restoration.ts`). */
  leave(): void;
}

let current: Navigator | undefined;

/**
 * A panel's own history (BloomUI's `Deck`): the environment value `deckPanel` a panel gives the stack drawn inside it. The stack then keeps its
 * routes in the panel's state (`entries` are paths, as the app's routes name them, so they persist), starts from them (or from the panel's
 * `source` path), and never touches the browser's history or the page's pathname: the page's history is the main panel's.
 */
export interface PanelHistory {
  /** The panel's root: the path its stack starts from when it has no entries. */
  readonly source: string;
  /** The paths of the panel's screens, the front one last. */
  readonly entries: readonly string[];
  /** The stack changed: its screens' paths, the front one last. */
  readonly change: (entries: string[]) => void;
}

/** The stacks of panels, by the element that draws each: a push comes from an element, and goes to the stack that holds it. */
const panelStacks = new WeakMap<Element, Navigator>();
/** Where the person last pressed, typed or focused: the panel a `push(...)` from a handler belongs to. */
let lastInteraction: EventTarget | null = null;
if (typeof document !== 'undefined') {
  for (const type of ['pointerdown', 'keydown', 'focusin'] as const)
    document.addEventListener(type, (event) => (lastInteraction = event.target), { capture: true, passive: true });
}

/** The stack a navigation goes to: the panel's that holds what the person last used, else the page's. */
function stackOfInteraction(): Navigator | undefined {
  const target = lastInteraction instanceof Element ? lastInteraction : null;
  for (let e = target?.closest('.bl-navigation-stack'); e; e = e.parentElement?.closest('.bl-navigation-stack') ?? null) {
    const panel = panelStacks.get(e);
    if (panel) return e.isConnected ? panel : undefined;
  }
  return undefined;
}

/** The page's path without the app's base (`/@nate`), what `@Environment(\.pathname)` reads: it follows every push, replace, back and forward. */
const [pathname, setPathname] = $signal<string>('/');
const currentPath = (): string => withoutBase(globalThis.location?.pathname ?? '/');

/** `@Environment(\.pathname)`: the path of the screen in front, a getter. */
export function $pathname(): Getter<string> {
  return pathname;
}

function front(): Navigator {
  const panel = stackOfInteraction();
  if (panel) return panel;
  if (!current) throw new Error('Bloom: no NavigationStack is mounted');
  return current;
}

/**
 * A route as the program holds it. An enum whose cases hold no values is a union of their names (`"detail"`) in
 * what the compiler emits, and one with any is a tagged value (`{ kind: "detail", id }`); the navigator keeps
 * every route as the second and gives the program the form its enum has.
 */
function asRoute(route: unknown): Route {
  return typeof route === 'string' ? { kind: route } : (route as Route);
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

/** A panel's stack: the screens its entries name, else its source's, else the app's root. */
function panelStackAt(history: PanelHistory): readonly Route[] {
  const named = history.entries.map((path) => routeOfPath(withoutBase(path))).filter((r): r is Route => r !== undefined);
  if (named.length > 0) return named;
  return [routeOfPath(withoutBase(history.source)) ?? { kind: installed().root }];
}

export function navigationPush<R>(route: R): void {
  const navigator = front();
  navigator.leave();
  const next = [...navigator.stack(), asRoute(route)];
  if (!navigator.panel) globalThis.history?.pushState({ bloomStack: next }, '', routePath(asRoute(route)));
  navigator.set(next);
}

export function navigationReplace<R>(route: R): void {
  const navigator = front();
  navigator.leave();
  const next = [...navigator.stack().slice(0, -1), asRoute(route)];
  if (!navigator.panel) globalThis.history?.replaceState({ bloomStack: next }, '', routePath(asRoute(route)));
  navigator.set(next);
}

/** Back to the screen under this one: the browser's own back, which `popstate` follows; in a panel, its own stack's. */
export function navigationBack(): void {
  const navigator = front();
  if (navigator.stack().length <= 1) return;
  if (navigator.panel) {
    navigator.leave();
    navigator.set(navigator.stack().slice(0, -1));
  } else globalThis.history?.back();
}

export function navigationCanGoBack(): boolean {
  return (stackOfInteraction() ?? current)?.stack().length! > 1;
}

export function navigationHref<R>(route: R): string {
  return routePath(asRoute(route));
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
  // A stack in a Deck's panel keeps its screens in the panel's state and leaves the page's history to the main panel.
  const panelEnv = context()?.env?.get('deckPanel');
  const history = panelEnv === undefined ? undefined : ($v(panelEnv) as PanelHistory | undefined);
  const [stack, setStack] = $signal<readonly Route[]>(
    history ? panelStackAt(history) : stackAt(globalThis.history?.state),
  );
  // Where each screen was left, by the route that draws it: written back when it is drawn again (`scroll-restoration.ts`).
  const screens = el('div', 'bl-navigation-screens');
  const places = scrollPlaces();
  let drawn: string | undefined;
  if (!history)
    globalThis.history?.replaceState(
      { ...(globalThis.history.state as object | null), bloomStack: stack() },
      '',
      routePath(stack()[stack().length - 1]!),
    );
  const navigator: Navigator = {
    panel: history !== undefined,
    stack,
    set: (next) => {
      setStack(next);
      if (history) history.change(next.map(routePath));
      else setPathname(currentPath());
    },
    leave: () => places.leave(screens, drawn),
  };
  if (!history) setPathname(currentPath());
  const previous = current;
  if (!history) current = navigator;
  const follow = (event: PopStateEvent) => {
    navigator.leave();
    navigator.set(stackAt(event.state));
  };
  if (!history) globalThis.addEventListener?.('popstate', follow);
  onCleanup(() => {
    globalThis.removeEventListener?.('popstate', follow);
    if (!history) current = previous;
  });
  const host: BloomElement = el('div', 'bl-navigation-stack');
  if (history) panelStacks.set(host, navigator);
  // Whether the screen in front takes the tab bar's place (`.replacesBottomBar()`): the bar steps aside while it is.
  const [replaced, setReplaced] = $signal(false);
  const replacing = (screen: Node) =>
    setReplaced(screen instanceof HTMLElement && screen.hasAttribute('data-replaces-bottom-bar'));
  // What changes the screen: the front route and how deep it is.
  const key = $derive(() => `${stack().length}:${JSON.stringify(stack()[stack().length - 1])}`);
  const hide = () => places.persist(screens, drawn);
  globalThis.addEventListener?.('pagehide', hide);
  onCleanup(() => globalThis.removeEventListener?.('pagehide', hide));
  insert(
    screens,
    $r(() => {
      const here = key();
      return untrack(() => {
        drawn = here;
        const routes = stack();
        const front = routes[routes.length - 1]!;
        const draw = () =>
          front.kind === NOT_FOUND
            ? notFoundScreen(String(front.path ?? ''))
            : destination((plainRoutes() ? front.kind : front) as R);
        // A screen pushed over another gets Back: every top toolbar drawn in it takes it (`navigationBack`), so the one that is drawn has
        // it, whichever level of the screen's own view declared that toolbar.
        const screen =
          routes.length > 1
            ? $provide([[environmentValues.navigationBack, navigationBack]], draw)
            : draw();
        replacing(screen);
        // The box holds the screen in front alone: its place is read from, and written to, what it holds (the screen may only be a region until it is inserted).
        places.enter(screens, here);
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
      navigator.leave();
      globalThis.history?.replaceState({ bloomStack: next }, '', routePath(route));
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
