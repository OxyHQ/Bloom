// The standard library's navigator on the DOM (`NavigationStack`, `push`, `replace`, `dismiss`: its
// `./routing`), as `Navigation.bloom` names it: the app's routes are the cases of its `Routable` enum,
// the stack is the screens drawn one over the other (the front one is the page), and the browser's
// history is the stack's, so the back button, a reload and a link to `/c/42` all land on a screen.
//
// The DOM build gives the entry the route table (`installRoutes`, from the enum), as the Android build
// gives its router its own. A route is the value the compiler emits for a case: `{ kind: "detail", id }`.
import { el, insert, type Node } from './core';
import { barTab, BottomBar, FAB, type TabBadgeValue } from './bottom-bar';
import { Icon, type BloomElement } from './nodes';
import { $derive, $r, $signal, effect, onCleanup, untrack } from './reactive';

/** A route as the DOM emits a case: its name as `kind`, its associated values by label. */
export type Route = { readonly kind: string; readonly [label: string]: unknown };

/** The app's routes: the root case, each case's associated values in order, and the tab bar's pages. */
export interface RouteTable {
  readonly root: string;
  /** Cases that live at an address of their own (`gemie: "/@[username]"`): `[label]` is that value, the rest is as written. */
  readonly paths?: Readonly<Record<string, string>>;
  readonly routes: Readonly<
    Record<string, readonly { readonly label: string; readonly type: string }[]>
  >;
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

function routePathInApp(route: Route): string {
  // The address of a page that is not found stays what was typed.
  if (route.kind === NOT_FOUND) return String(route.path ?? '/');
  const { root } = installed();
  const params = installed().routes[route.kind] ?? [];
  const values = params.map(({ label }) => route[label]);
  while (values.length > 0 && values[values.length - 1] === undefined) values.pop();
  if (route.kind === root && values.length === 0) return '/';
  const pattern = installed().paths?.[route.kind];
  if (pattern !== undefined)
    return pattern.replace(/\[(\w+)\]/g, (_, label: string) =>
      encodeURIComponent(String(route[label] ?? '')),
    );
  return `/${[routeSegment(route.kind), ...values.map((v) => encodeURIComponent(String(v)))].join('/')}`;
}

/** The value a path's text gives a parameter of this type. */
function parameter(type: string, text: string): unknown {
  const base = type.replace(/\?$/, '');
  return base === 'Int' || base === 'Double' || base === 'Float'
    ? Number(text)
    : base === 'Bool'
      ? text === 'true'
      : text;
}

/** A path segment as text (`%40pepe` is `@pepe`); one that is not valid percent-encoding is left as it was. */
function decoded(segment: string): string {
  try {
    return decodeURIComponent(segment);
  } catch {
    return segment;
  }
}

/** The route a case's own address (`/@[username]/details`) names for these segments, or `undefined`. A segment is text, or text around one `[label]`. */
function routeAtPattern(
  kind: string,
  pattern: string,
  segments: readonly string[],
  params: readonly { label: string; type: string }[],
): Route | undefined {
  const parts = pattern.split('/').filter((s) => s !== '');
  if (parts.length !== segments.length) return undefined;
  const route: Record<string, unknown> = { kind };
  for (const [index, part] of parts.entries()) {
    // A link may write the `@` as `%40`: the segment is compared as the text it is.
    const raw = decoded(segments[index] as string);
    const slot = /^([^[]*)\[(\w+)\](.*)$/.exec(part);
    if (!slot) {
      if (part !== raw) return undefined;
      continue;
    }
    const [, before = '', label = '', after = ''] = slot;
    if (
      !raw.startsWith(before) ||
      !raw.endsWith(after) ||
      raw.length <= before.length + after.length
    )
      return undefined;
    const type = params.find((p) => p.label === label)?.type ?? 'String';
    route[label] = parameter(type, raw.slice(before.length, raw.length - after.length));
  }
  return route as Route;
}

/** The route a path names (`/c/42`), or `undefined` when it names none of the app's. */
export function routeOfPath(path: string): Route | undefined {
  const { root, routes } = installed();
  const segments = path.split('/').filter((s) => s !== '');
  if (segments.length === 0) return { kind: root };
  const own = Object.entries(installed().paths ?? {}).sort(
    ([, a], [, b]) => (a.match(/\[/g)?.length ?? 0) - (b.match(/\[/g)?.length ?? 0),
  );
  for (const [kind, pattern] of own) {
    const named = routeAtPattern(kind, pattern, segments, routes[kind] ?? []);
    if (named) return named;
  }
  const [name, ...rest] = segments as [string, ...string[]];
  const kind = Object.keys(routes).find((c) => routeSegment(c) === name);
  if (kind === undefined) return undefined;
  const params = routes[kind] as readonly { label: string; type: string }[];
  const required = params.filter(
    (p, i) => !(i === params.length - 1 && p.type.endsWith('?')),
  ).length;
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

export function navigationPush<R>(route: R): void {
  const navigator = front();
  const next = [...navigator.stack(), asRoute(route)];
  globalThis.history?.pushState({ bloomStack: next }, '', routePath(asRoute(route)));
  navigator.set(next);
}

export function navigationReplace<R>(route: R): void {
  const navigator = front();
  const next = [...navigator.stack().slice(0, -1), asRoute(route)];
  globalThis.history?.replaceState({ bloomStack: next }, '', routePath(asRoute(route)));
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
  globalThis.history?.replaceState(
    { bloomStack: stack() },
    '',
    routePath(stack()[stack().length - 1]!),
  );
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
