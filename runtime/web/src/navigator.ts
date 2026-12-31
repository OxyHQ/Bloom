// The standard library's navigator on the DOM (`NavigationStack`, `NavigationPanel`, `push`, `replace`, `dismiss`: its
// `./routing`), as `Navigation.bloom` names it: the app's routes are the cases of its `Routable` enum,
// the stack is the screens drawn one over the other (the front one is the page), and the browser's
// history is the stack's, so the back button, a reload and a link to `/c/42` all land on a screen.
// Each stack has a history of its own (`navigation-history.ts`); a stack inside a `NavigationPanel` navigates apart from the others, and only the
// active panel shares the address bar with the browser (`navigation-url.ts`, `docs/panel-navigation.mdx`).
//
// The DOM build gives the entry the route table (`installRoutes`, from the enum), as the Android build
// gives its router its own. A route is the value the compiler emits for a case: `{ kind: "detail", id }`.
import { bind, el, insert, type Node } from './core';
import { $provide, type EnvironmentKey, environmentValues, ownCall } from './environment';
import {
  freshKey,
  type HistoryEntry,
  moved,
  type NavigationState,
  normalizeHistory,
  pushed,
  replaced,
  serializeHistory,
} from './navigation-history';
import {
  registerUrlClient,
  savedPageTape,
  type UrlClient,
  urlGo,
  urlOwner,
  urlPush,
  urlReplace,
  urlSeed,
} from './navigation-url';
import {
  defineStackHost,
  holdListEnd,
  keepPlace,
  type Places,
  scrollPlaces,
  STACK_HOST,
} from './scroll-restoration';
import {
  matchSlots,
  type Params,
  parameter,
  parsePattern,
  pathOf,
  queryNames,
  rank,
  type Slot,
  valueCount,
} from './route-pattern';
import { appBase } from './app-address';
import { keepPanelFrame, morph } from './morph';
import { openDeckDetail, presentRelated } from './related-panel';
import { relatedSheetHost, type RelatedSheetHost } from './sheet';
import { inSharedMove } from './shared-element';
import type { NavigationTransitionValue } from './sweep';
import { stackHeldAt } from './chrome-stack';
import { scrollerOf, scrollTo } from './tab-transition';
import { scrollListToRow } from './list';
import { COVERED, coveredChanged, rootChanged } from './marks';
import { followAppLink, navigateTo, onMenuExit, setLinkFollower } from './navigation';
import { openURLAction } from './open-url';
import { yieldToInner } from './inner-press';
import {
  barTab,
  bareTabBar,
  type BarModeSource,
  BottomBar,
  installTabGlyphs,
  type DestinationAvatarValue,
  type TabBadgeValue,
} from './bottom-bar';
import {
  HIDDEN,
  publishStackMode,
  TABS,
  toolbarSlot,
  type ToolbarSlot,
} from './bottom-toolbar-mode';
import type { BloomElement } from './nodes';
import {
  $derive,
  $r,
  $signal,
  $v,
  type Context,
  context,
  currentOwner,
  effect,
  type Getter,
  onCleanup,
  root as ownerRoot,
  untrack,
  type Value,
} from './reactive';

/** A route as the DOM emits a case: its name as `kind`, its associated values by label. */
export type Route = { readonly kind: string; readonly [label: string]: unknown };

/** The app's routes: the root case, each case's associated values in order, and the tab bar's pages. */
export interface RouteTable {
  readonly root: string;
  /** Cases that live at an address of their own (`gemie: "/@:handle"`, their `@route`): `:label` is that value, the rest is as written. */
  readonly paths?: Readonly<Record<string, string>>;
  /**
   * Cases that redirect (`@redirect("/")`): the path each sends to. A redirecting case is an address, not a screen of its own: once its screen has appeared the stack replaces
   * its entry with the route the path names, and an address that names one opens the stack at that entry alone (nothing under it, no tape to seed in the browser).
   */
  readonly redirects?: Readonly<Record<string, string>>;
  /**
   * Cases that are tabs of a screen (`@tab("/@:handle")`): the address of that screen, its `:label`s the case's values. Two entries whose cases name the same
   * address once their values are filled in are tabs of one screen: the stack moving from one to the other keeps the screen and draws its `TabContent` again.
   */
  readonly tabOf?: Readonly<Record<string, string>>;
  /**
   * Cases whose screen stays for every address of the case (`@reuse`): a push of another address of the case in front is a new entry (Back gives the address
   * before back) drawn by the same screen, whose values change in place. A replace with the same case keeps its screen for any case.
   */
  readonly reuses?: readonly string[];
  readonly routes: Readonly<Record<string, Params>>;
  readonly tabs: readonly {
    readonly case: string;
    readonly title: string;
    readonly icon: string;
  }[];
}

/** A tab as the app writes it: `Tab(route:, title:, icon:)`. */
export interface TabValue {
  readonly route: Route;
  readonly title: string;
  readonly icon: string;
  /** `.badge(.dot)`: a mark on the tab that something new is there. */
  readonly marker?: TabBadgeValue | null;
  /** `.avatar(DestinationAvatar(url:name:))`: a person's picture in the glyph's place. */
  readonly picture?: DestinationAvatarValue | null;
  /** `.onReselect { }`: what a press on the tab already in front, at its root, does (the screen back to its top, read again). */
  readonly reselect?: (() => void) | null;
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
  // A bar the app draws itself from a list of tabs (`BottomBar(tabs)`) finds its glyphs by the same names.
  installTabGlyphs(icons);
}

function installed(): RouteTable {
  if (!table) throw new Error('Bloom: the route table of the NavigationStack was not installed');
  return table;
}

/** A case's path segment: its name in kebab-case (`trendGraph` is `trend-graph`). */
export function routeSegment(name: string): string {
  return name.replace(/[A-Z]/g, (c, at: number) => `${at > 0 ? '-' : ''}${c.toLowerCase()}`);
}

/** What the page is served under (`--base`): `/`, or `/app/`. */
const webBase = appBase;

/** An address of the page as the app's routes name it: without the base. */
function withoutBase(path: string): string {
  const base = webBase();
  if (base === '/') return path;
  if (path === base.slice(0, -1)) return '/';
  return path.startsWith(base) ? `/${path.slice(base.length)}` : path;
}

/** The screen a route is a tab of (`@tab`): `tab:` and that screen's address with the route's values in it (`tab:/@pepe`); none for a route that is no tab. */
function tabScreenOf(route: Route): string | undefined {
  const pattern = table?.tabOf?.[route.kind];
  if (pattern === undefined) return undefined;
  return `tab:${pattern === '/' ? '/' : pathOf(parsePattern(pattern), route)}`;
}

/** The route kind of the screen an address that names none of the app's draws. */
const NOT_FOUND = '$notFound';

/** Whether a screen of `kind` stays while the stack pushes another address of its case (`@reuse`). */
function reuses(kind: string): boolean {
  return table?.reuses?.includes(kind) ?? false;
}

/**
 * The route a kept screen is drawn for: one value for the screen's life, whose values are those of the entry the screen shows now (`current`). Its case never
 * changes (a screen stays only for addresses of its own case); each value is read where the screen reads it, so what a view draws from `id` follows the
 * address, as any other reactive read does, and nothing is built again.
 */
function liveRoute(kind: string, current: Getter<Route>): Route {
  const live: Record<string, unknown> = {};
  Object.defineProperty(live, 'kind', { value: kind, enumerable: true });
  const labels =
    kind === NOT_FOUND ? ['path'] : (installed().routes[kind] ?? []).map((p) => p.label);
  for (const label of labels)
    Object.defineProperty(live, label, { get: () => current()[label], enumerable: true });
  return Object.freeze(live) as Route;
}

/** `/` for the root, `/c/42` for `c(id: "42")`; an Optional last value that is `none` is left off. Under the page's base. */
export function routePath(route: Route): string {
  const path = routePathInApp(route);
  const base = webBase();
  return base === '/' || route.kind === NOT_FOUND ? path : `${base.slice(0, -1)}${path}`;
}

/** The name in the address of the query value `label` of the case `kind` holds: the one its address gives it (`?screen=:startsAt`), else the label. */
function queryName(kind: string, label: string): string {
  const own = installed().paths?.[kind];
  return (own === undefined ? undefined : queryNames(own)[label]) ?? label;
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
  const slots = slotsOf(route.kind);
  const path = pathOf(slots, route);
  // A value the address has no segment for is the query (`@route("/feeds/view")` above `case feedView(descriptor: String)` is `/feeds/view?descriptor=trending`).
  const query = new URLSearchParams();
  for (const { label } of params) {
    const value = route[label];
    if (slots.some((slot) => slot.param === label) || value === undefined || value === null)
      continue;
    query.append(queryName(route.kind, label), String(value));
  }
  const rest = query.toString();
  return rest ? `${path}?${rest}` : path;
}

/** The route a path names (`/c/42`, `/@pepe`), or `undefined` when it names none of the app's. */
export function routeOfPath(address: string): Route | undefined {
  const { root, routes } = installed();
  const [withQuery = ''] = address.split('#');
  const at = withQuery.indexOf('?');
  const path = at < 0 ? withQuery : withQuery.slice(0, at);
  const query = new URLSearchParams(at < 0 ? '' : withQuery.slice(at + 1));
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
    const params = routes[kind] ?? [];
    const named = matchSlots(kind, slots, segments, params);
    if (!named) continue;
    // The values the address has no segment for come from the query; one that is not optional and is not there names no route.
    let complete = true;
    for (const { label, type } of params) {
      if (slots.some((slot) => slot.param === label)) continue;
      const text = query.get(queryName(kind, label));
      if (text === null) {
        if (!type.endsWith('?')) complete = false;
        continue;
      }
      const value = parameter(type, text);
      if (typeof value === 'number' && Number.isNaN(value)) complete = false;
      else named[label] = value;
    }
    if (complete) return named as Route;
  }
  return undefined;
}

// ---- navigators ------------------------------------------------------------------------------
//
// A `NavigationStack` makes one navigator: a history (`navigation-history.ts`: entries and the place in front) and what draws it. The page's own stack is the one the browser's
// history and address bar follow; a stack drawn inside a `NavigationPanel` has a history of its own (it never reads or writes the address bar unless its panel is the active one:
// `navigation-url.ts`). Apps with one stack keep that stack, implicitly. Docs: `docs/panel-navigation.mdx`.

/**
 * What a `NavigationPanel` gives the stack drawn inside it. `active` and `state` are thunks the stack reads where it draws (in its own effects), not values read where
 * the panel is made: a panel made again for every change of what it reads would lose its screens.
 */
export interface PanelOptions {
  /** The panel's name: the scope of its entries' keys and scroll places. Unique on the page, and the same one every time the panel is made again. */
  readonly id: string;
  /** Whether it is the panel the person is in: the one that owns the address bar, and gets the browser's Back and Forward. */
  readonly active: () => boolean;
  /** The path its stack starts from, when it has no history yet (`/explore`); the app's root otherwise. */
  readonly source?: string | undefined;
  /**
   * A history the host owns (controlled): the stack draws what it holds, and `onChange` is how it asks to change, so the host stores what it is given and the
   * stack draws it back. `undefined` (the host has none yet) starts the panel from its `source`. Without `state` the panel keeps its own history.
   */
  readonly state?: (() => NavigationState | undefined) | undefined;
  /** The history changed (every push, replace, back, forward or go): what to save to restore it. */
  readonly onChange?: ((state: NavigationState) => void) | undefined;
  /** Opens a path in a new panel (a Deck's `add`), for `NavigationLink(…, newPanel: true)`, a ⌘/Ctrl-click and `openInNewPanel`. */
  readonly openPanel?: ((path: string) => void) | undefined;
  /** The places the host holds for the panel's screens, by entry key (`scroll-restoration.ts`): where a screen is put back from. `undefined` for none yet; without it the session's. */
  readonly scroll?: (() => Places | undefined) | undefined;
  /** The places were written (a screen was left, the page is being hidden): what the host saves to restore them. */
  readonly onScroll?: ((places: Places) => void) | undefined;
}

const panelKey = Object.freeze({
  name: 'navigationPanel',
  defaultValue: undefined,
}) as EnvironmentKey<PanelOptions | undefined>;
const navigatorKey = Object.freeze({
  name: 'navigator',
  defaultValue: undefined,
}) as EnvironmentKey<Navigator | undefined>;

/**
 * `.onScreenFocus`'s question: whether the screen a view is drawn in is the one in front (a getter). A stack's screens read it from their environment, and a tab kept
 * by `TabContent` reads its own: its screen in front and the tab shown. Outside any stack there is none, and a view is in front.
 */
export const screenActiveKey = environmentValues.screenActive;

/**
 * A subtree kept alive while it is out of sight: Bloom's one retention, for a stack's screens (`navigationRoot`) and for any view that keeps a child while
 * another is shown (a tabs screen's pages: `keepAlive`).
 */
export interface Kept {
  /** Its own box (`display: contents`): out of the page's layout while it is covered. */
  readonly box: HTMLElement;
  /** What it drew. */
  readonly node: Node;
  /** Whether it is in sight: what `.onScreenFocus` in it reads (`screenActive`). */
  readonly active: Getter<boolean>;
  /** What had the focus in it when it was covered: where the focus goes back to. */
  readonly focus: Element | null;
  /** Covers it: out of the layout, the accessibility tree and the focus order, its sound and videos paused, claiming nothing of the page; kept as it is. */
  cover(): void;
  /** In sight again as it was left; what was taken from it while covered (a view another child took over) goes back where it was. */
  uncover(): void;
  /** Ends it: every computation it made, its tasks, its observers; its box leaves the page. */
  dispose(): void;
}

/**
 * `keepAlive(parent, className, made, build, inside)`: keeps what `build` draws alive in a box of its own appended to `parent` (with `className`), as its own
 * reactive root under `made` (the context its environment is read from: `context()` where the keeper is built), in sight until it is covered. Its views read
 * `screenActive` (`.onScreenFocus`): `inside` (a getter: the screen around it is in front, when it is in one) and whether it is covered. While it is covered, a node
 * another child of `parent` takes (a view the screen built once and hands to each tab) is noted, and given back where it was when it is uncovered. Nothing it drew
 * is drawn again, and no `.task` in it runs again, until it is disposed. The caller decides what it keeps and when it lets go (`dispose`).
 */
export function keepAlive(
  parent: HTMLElement,
  className: string,
  made: Context | null,
  build: () => Node,
  inside?: Value<boolean | undefined>,
): Kept {
  const box = el('div', className);
  parent.appendChild(box);
  const [own, setOwn] = $signal(true);
  const active = $r(() => $v(inside) !== false && own());
  let node: Node = null;
  const end = ownerRoot(
    (dispose) => {
      node = $provide([[screenActiveKey as EnvironmentKey<unknown>, active]], build);
      insert(box, node);
      return dispose;
    },
    true,
    made,
  );
  let watch: MutationObserver | undefined;
  let taken: MutationRecord[] = [];
  let focus: Element | null = null;
  return {
    box,
    get node() {
      return node;
    },
    active,
    get focus() {
      return focus;
    },
    cover() {
      if (box.hidden) return;
      const focused = globalThis.document?.activeElement ?? null;
      focus = focused && box.contains(focused) ? focused : null;
      // A kept player (`VideoPlayer.keepAlive`, the shell's media dock) plays on: it is told where it was before the screen hides, the place
      // its picture moves from as the dock takes it (`video.ts`'s `VIDEO_KEPT` and `VIDEO_COVER`, named here so the stack does not load the video module).
      // A video in a shared view the change moves (`.sharedElement`) plays on: the view of it on the screen that comes takes the same
      // element (one player), and if none does the change pauses it (`morph.ts`).
      for (const media of box.querySelectorAll<HTMLMediaElement>('video, audio')) {
        if (media.hasAttribute('data-bl-kept')) media.dispatchEvent(new Event('bl-video-cover'));
        else if (!media.paused && !inSharedMove(media)) media.pause();
      }
      // Its fade-in is its arrival's: shown again it does not play it again.
      box.removeAttribute('data-direction');
      box.hidden = true;
      box.style.display = 'none';
      box.setAttribute('inert', '');
      box.setAttribute(COVERED, '');
      taken = [];
      if (typeof MutationObserver === 'function') {
        watch = new MutationObserver((records) => taken.push(...records));
        watch.observe(box, { childList: true, subtree: true });
      }
      setOwn(false);
      coveredChanged();
    },
    uncover() {
      if (watch) {
        taken.push(...watch.takeRecords());
        watch.disconnect();
        watch = undefined;
      }
      // What the children shown since took from it goes back where it was, the latest move first.
      for (let at = taken.length - 1; at >= 0; at--) {
        const { target, removedNodes, nextSibling } = taken[at]!;
        if (!box.contains(target)) continue;
        const next = nextSibling?.parentNode === target ? nextSibling : null;
        for (const moved of removedNodes)
          if (moved.isConnected && parent.contains(moved) && !box.contains(moved))
            target.insertBefore(moved, next);
      }
      taken = [];
      box.hidden = false;
      box.style.display = '';
      box.removeAttribute('inert');
      box.removeAttribute(COVERED);
      setOwn(true);
      coveredChanged();
    },
    dispose() {
      watch?.disconnect();
      end();
      box.remove();
    },
  };
}

interface Navigator extends UrlClient {
  /** The history, read where a view draws it: it draws again when the history changes. */
  readonly history: Getter<NavigationState>;
  /** The routes from the first entry to the one in front: what the stack has under its front screen. */
  stack(): readonly Route[];
  push(route: Route): void;
  replace(route: Route): void;
  go(delta: number): void;
  /**
   * Back as the drawn Back does it: to the screen under the one in front, else (a screen at the foot that is not the stack's root and not a tab's page: a page
   * opened by its address, a screen that replaced the foot) the root in its place.
   */
  back(): void;
  /** Whether `back()` has somewhere to go. */
  canGoBack(): boolean;
  /** The history as it stands now (a copy: paths and keys). */
  snapshot(): NavigationState;
  /** The tab chosen: its page alone. */
  reset(route: Route): void;
  /** The screen in front is about to be left: keep where it was scrolled to (`scroll-restoration.ts`). */
  leave(): void;
  /** A kept part of the screen in front is in sight again (a tab of it `TabContent` kept): the screen goes back to where its entry was left, at once. */
  settle(): void;
  /** Opens `path` in a new panel when the host has a way to; false when it has none. */
  openPanel(path: string): boolean;
  /**
   * The screen in front back at its very top, smoothly, its header and tabs above the first row included: the one request the tab pressed
   * again makes before its reselect and `@Environment(\.scrollToTop)` makes. Whether it was away from the top.
   */
  scrollToTop(): boolean;
  /**
   * The same request's sibling, `@Environment(\.scrollTo)`: the screen in front's list that holds the row `id` (its lists in sight first) taken to
   * that row, smoothly, whether the row is drawn yet or not. Whether a list holds it; none does: nothing moves, and nothing is kept for later.
   */
  scrollTo(id: string): boolean;
}

const navigators: Navigator[] = [];

/**
 * What a web build whose route screens are split (`route-views.ts`) still loads before a route's screen can be drawn: none when its views are
 * all here, and always none in `bloom dev web` and a build that splits nothing.
 */
let routeViewsLoading: (kind: string) => Promise<unknown> | undefined = () => undefined;

/** `route-views.ts` hands the stack the loads a route's screen waits for, once it knows each route's views. */
export function setRouteViewsLoading(
  loading: (kind: string) => Promise<unknown> | undefined,
): void {
  routeViewsLoading = loading;
}

/**
 * The longest a change of screen waits for the code of the screen it opens. A screen drawn before its code is there was drawn empty and
 * filled in a moment later, its toolbars and content jumping in under the transition, the first time each screen was opened after a load
 * (mention.org, 2026-12-14); a link stalled past this opens the screen anyway, which then draws itself in place once its code comes.
 */
const VIEWS_WAIT_MS = 4000;

/** The path of the screen in front of the navigator that owns the address (the active panel of a Deck, else the page's stack), without the app's base. */
const [pathname, setPathname] = $signal<string>('/');
const syncPathname = (): void => {
  const owner = urlOwner() as Navigator | undefined;
  // The path only: an entry's fragment (`#cs=…`) is the address bar's, never the route's.
  setPathname(owner ? withoutBase(owner.path().split('#')[0] ?? '/') : '/');
};

/** `@Environment(\.pathname)`: the path of the screen in front of the active panel (else the page's stack), a getter. It follows every push, replace, back and forward. */
export function $pathname(): Getter<string> {
  return pathname;
}
/**
 * `@Environment(\.scrollToTop)`: the action that takes the screen the view is in back to its very top (`Navigator.scrollToTop`), the same the
 * tab pressed again does before its reselect. Read where the view is built, so it is the view's own stack (a Deck's panel), else the one in front.
 */
export function scrollToTopAction(): () => boolean {
  const own = viewNavigator();
  return () => {
    const navigator = own ?? (navigators.length > 0 ? front() : undefined);
    return navigator?.scrollToTop() ?? false;
  };
}

/**
 * `@Environment(\.scrollTo)`: the action that takes the list of the screen the view is in that holds a row to that row (`Navigator.scrollTo`), the
 * sibling of `scrollToTopAction`, read where the view is built for the same reason. `false`: no list of the screen holds the row now.
 */
export function scrollToAction(): (id: string) => boolean {
  const own = viewNavigator();
  return (id) => {
    const navigator = own ?? (navigators.length > 0 ? front() : undefined);
    return navigator?.scrollTo(String(id)) ?? false;
  };
}

/** Each stack's host element, to find the navigator a touch belongs to. */
const hosts = new WeakMap<Element, Navigator>();
/** The navigator the person last used (touched, typed in, focused): the one a bare `push(…)` of a handler goes to. */
let used: Navigator | undefined;
let tracking = false;

function navigatorAt(target: EventTarget | null): Navigator | undefined {
  for (
    let host = target instanceof Element ? target.closest('.bl-navigation-stack') : null;
    host;
    host = host.parentElement?.closest('.bl-navigation-stack') ?? null
  ) {
    const found = hosts.get(host);
    if (found) return found;
  }
  return undefined;
}

/** From now on the navigator a person touches is the one `push`, `replace` and `dismiss` of a handler act on. */
function track(): void {
  if (tracking || typeof document === 'undefined') return;
  tracking = true;
  for (const type of ['pointerdown', 'keydown', 'focusin'] as const)
    document.addEventListener(type, (event) => (used = navigatorAt(event.target)), {
      capture: true,
      passive: true,
    });
}

/**
 * The navigator a call that names none belongs to: the one the person last used, else the one that owns the address bar (the active panel, or the page's stack).
 * A screen's own views name theirs (`NavigationLink`, the Back of its toolbar): they are drawn inside it and read it from their environment.
 */
function front(): Navigator {
  const found =
    (used && navigators.includes(used) ? used : undefined) ??
    (urlOwner() as Navigator | undefined) ??
    navigators[navigators.length - 1];
  if (!found) throw new Error('Bloom: no NavigationStack is mounted');
  return found;
}

/** The navigator the view being drawn is in (a screen's own views read it from their environment), none outside any stack. */
function viewNavigator(): Navigator | undefined {
  const given = context()?.env?.get(navigatorKey.name);
  return given === undefined ? undefined : ($v(given) as Navigator | undefined);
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

/** The stack the page's address names (a link, a reload): the root, and under a screen that is not a tab's page the root as well. */
function stackAtAddress(): readonly Route[] {
  const { root } = installed();
  const path = globalThis.location?.pathname ?? '/';
  const named = routeOfPath(withoutBase(path) + (globalThis.location?.search ?? ''));
  // An address the app has no screen for is a screen that says so, over the root: never a blank page.
  if (!named)
    return [{ kind: root }, { kind: NOT_FOUND, path: path + (globalThis.location?.search ?? '') }];
  if (named.kind === root) return [{ kind: root }];
  // A tab's page is the stack's one screen, and so is a redirect's (it is replaced as soon as it has appeared, so nothing is under it and the browser's tape is not seeded);
  // any other screen opens over the root.
  return table?.tabs.some((tab) => tab.case === named.kind) || redirectOf(named)
    ? [named]
    : [{ kind: root }, named];
}

/** The cases of the stack the page's address names: the routes a web build loads before it draws (`route-views.ts`); none before the table is installed. */
export function routesAtAddress(): readonly string[] {
  return table ? stackAtAddress().map((route) => route.kind) : [];
}

/**
 * The case of the route a link names (`href`, resolved against the page's base): what an address about to be opened draws, so its views can
 * be asked for before it is (`route-views.ts`). None for an address of another origin, an address no route has, or before the table is installed.
 */
export function routeKindOfHref(href: string): string | undefined {
  if (!table) return undefined;
  let url: URL;
  try {
    url = new URL(href, globalThis.document?.baseURI ?? globalThis.location?.href);
  } catch {
    return undefined;
  }
  if (url.origin !== globalThis.location?.origin) return undefined;
  return routeOfPath(withoutBase(url.pathname) + url.search)?.kind;
}

/** The cases of the tab bar's tabs: the screens a press of the bar opens. */
export function tabRouteKinds(): readonly string[] {
  return table?.tabs.map((tab) => tab.case) ?? [];
}

/** Where a case with `@redirect` sends: the route its path names (`/` is the root), or none for a case that does not redirect. */
function redirectOf(route: Route): Route | undefined {
  const to = installed().redirects?.[route.kind];
  if (to === undefined) return undefined;
  return routeOfPath(to) ?? { kind: NOT_FOUND, path: to };
}

/**
 * The fragment an address pushed by `push(href:)` carried (`#cs=…` of `/c/1#cs=…`), held on its route under a key no route parameter
 * can name: the entry's path keeps it, so the address bar and a reload (whose tape holds the paths) keep it too.
 */
const FRAGMENT = Symbol('fragment');

/** The address of a route inside the app (no base): what a history entry holds, with the fragment it was pushed with. */
function entryPath(route: Route): string {
  const fragment = (route as { [FRAGMENT]?: string })[FRAGMENT] ?? '';
  return (route.kind === NOT_FOUND ? String(route.path ?? '/') : routePathInApp(route)) + fragment;
}

/** The fragment of an entry's path, with its `#` (`''` for none). */
function fragmentOf(entry: HistoryEntry | undefined): string {
  const at = entry?.path.indexOf('#') ?? -1;
  return entry && at >= 0 ? entry.path.slice(at) : '';
}

/** The route a history entry draws: the one it was opened with, else the one its path names, else the screen that says it is not found. */
function routeOfEntry(entry: HistoryEntry): Route {
  return (
    (entry.route as Route | undefined) ??
    routeOfPath(withoutBase(entry.path)) ?? { kind: NOT_FOUND, path: entry.path }
  );
}

/** The browser's address of an entry: its path under the page's base, with its fragment. */
function addressOf(entry: HistoryEntry): string {
  return routePath(routeOfEntry(entry)) + fragmentOf(entry);
}

export function navigationPush<R>(route: R, transition?: NavigationTransitionValue): void {
  const to = asRoute(route);
  turning(transition, (stack) => stack.push(to), to);
}

export function navigationReplace<R>(route: R, transition?: NavigationTransitionValue): void {
  const to = asRoute(route);
  turning(transition, (stack) => stack.replace(to), to);
}

/**
 * The transition a `push(route, transition:)` or `replace` asked for, held while the stack moves (it commits at once), with the control it was
 * pressed from (read now: the press is the event being handled). `.automatic`, or none, is Bloom's own change of screen (`morph.ts`).
 */
let asked:
  | { readonly transition: NavigationTransitionValue; readonly control: Element | null }
  | undefined;

function turning(
  transition: NavigationTransitionValue | undefined,
  move: (stack: Navigator) => void,
  to?: Route,
): void {
  const stack = front();
  const turn =
    transition?.kind === 'sweep' && globalThis.document !== undefined
      ? { transition, control: pressedControl() }
      : undefined;
  const go = () => {
    if (!turn) return move(stack);
    asked = turn;
    try {
      move(stack);
    } finally {
      asked = undefined;
    }
  };
  if (!onMenuExit) {
    go();
    return;
  }
  // Start fetching now, but leave the URL and current screen intact until the menu
  // is out of the transition's snapshot. A newer navigation wins while it closes.
  const before = stack.state();
  if (to) void routeViewsLoading(to.kind)?.catch(() => {});
  onMenuExit(() => {
    if (navigators.includes(stack) && stack.state() === before) go();
  });
}

/** The control a navigation was pressed from: the target of the event being handled (a press calls `push` inside it), else what has the focus. */
function pressedControl(): Element | null {
  const doc = globalThis.document;
  const target = (globalThis as { event?: Event }).event?.target;
  const hit =
    target instanceof Element
      ? (target.closest('button, a[href], [role="button"], [role="slider"], [role="tab"]') ??
        target)
      : null;
  if (hit && hit !== doc.documentElement && hit !== doc.body) return hit;
  const active = doc.activeElement;
  return active && active !== doc.body && active !== doc.documentElement ? active : null;
}

let sweeper: typeof import('./sweep') | undefined;
let sweeperLoading: Promise<typeof import('./sweep')> | undefined;
/** How long a first sweep waits for its module (it is loaded on the first one, not with the page) before the screen changes without it. */
const SWEEP_LOAD_WAIT = 300;

/**
 * Changes the screen behind a sweep (`sweep.ts`), the module loaded on the first one; `otherwise` where none plays (reduced motion, no WebGL,
 * no view transitions, the module not there in time). `current` is whether the change is still the stack's: a later one has applied its own.
 */
function sweepOr(
  apply: () => void,
  turn: NonNullable<typeof asked>,
  otherwise: () => void,
  current: () => boolean,
): void {
  const play = (module: typeof import('./sweep')) => {
    if (current() && !module.sweepScreen(apply, turn.transition, turn.control)) otherwise();
  };
  if (sweeper) {
    play(sweeper);
    return;
  }
  let settled = false;
  const fallBack = () => {
    if (settled) return;
    settled = true;
    if (current()) otherwise();
  };
  const timer = setTimeout(fallBack, SWEEP_LOAD_WAIT);
  sweeperLoading ??= import('./sweep').then((module) => (sweeper = module));
  sweeperLoading.then(
    (module) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      play(module);
    },
    () => {
      clearTimeout(timer);
      fallBack();
    },
  );
}

/**
 * `push(href: "/p/42")`, `replace(href:)`: goes to an address as expo-router's router does. A path the app has a route for opens that route, pushed over the screen
 * in front (or in its place); anything else (a URL with a scheme, `//host/…`, a path no route names) opens outside the app, as `@Environment(\.openURL)` does.
 * Callable anywhere, in a view or not: it moves the stack in front.
 */
export function navigationAddress(href: string, replacing = false): void {
  if (!href) return;
  const outside = /^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith('//');
  const named = outside || !table ? undefined : routeOfPath(withoutBase(href));
  // A fragment (`/c/1#cs=…`, a secret handed to the page) stays on the entry's address.
  const hashAt = href.indexOf('#');
  const route =
    named && hashAt >= 0 && hashAt < href.length - 1
      ? ({ ...named, [FRAGMENT]: href.slice(hashAt) } as Route)
      : named;
  if (route === undefined) {
    openURLAction({ absoluteString: href });
    return;
  }
  if (replacing) navigationReplace(route);
  else navigationPush(route);
}

/**
 * A plain click on a link (`<a href>`) to an address of the app goes through the stack, as `NavigationLink`'s does, never as a load of
 * the whole page: a primary click with no modifier key, on a link with no `target` or `download`, to this origin, whose path a route
 * names (one no route names, another origin, a fragment of this same page, are the browser's). Every link of the page reaches it: one
 * `.link(href)` draws (`m$link`, which keeps its click from the rows around it and asks here itself), and any other `<a>` (Markdown's,
 * a bubble's, a page's own HTML) through the document, once the press handlers inside it had their turn.
 */
function followLink(event: MouseEvent, link: Element): boolean {
  if (
    event.defaultPrevented ||
    event.button !== 0 ||
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey
  )
    return false;
  if (navigators.length === 0 || !table || link.hasAttribute('download')) return false;
  if ((link.getAttribute('target') ?? '_self') !== '_self' || !link.hasAttribute('href'))
    return false;
  const at = globalThis.location;
  let url: URL;
  try {
    url = new URL(link.getAttribute('href') ?? '', at?.href);
  } catch {
    return false;
  }
  if (!at || url.origin !== at.origin) return false;
  // A fragment of the page it is on is the browser's (a jump within it).
  if (url.hash !== '' && url.pathname === at.pathname && url.search === at.search) return false;
  const path = `${url.pathname}${url.search}`;
  if (routeOfPath(withoutBase(path)) === undefined) return false;
  event.preventDefault();
  navigationAddress(`${path}${url.hash}`);
  return true;
}

setLinkFollower(followLink);
// Any other link of the page: after the handlers on the way, so a press that took the click (`.onPress` on a `.link`) keeps it.
globalThis.document?.addEventListener('click', (event) => {
  const target = event.target;
  const link = target instanceof Element ? target.closest('a[href]') : null;
  // A control inside the link (a button an app drew in its own anchor) took the click: the link stays shut (`inner-press.ts`).
  if (link && !yieldToInner(event, link)) followAppLink(event, link);
});

/** Back to the screen under this one. */
export function navigationBack(): void {
  turning(undefined, (stack) => stack.back());
}

/** A route opened with `present(route)`: the stack and the entry that draw it, and how its awaiter is answered. */
interface Presented {
  readonly navigator: Navigator;
  readonly key: string;
  readonly resolve: (value: unknown) => void;
}

/** The presentations not answered yet, the latest last. */
const presented: Presented[] = [];

/** Whether `key` is still in `navigator`'s stack: the entry in front or one under it (Back leaves what it left ahead, never in the stack). */
function inStack(navigator: Navigator, key: string): boolean {
  const { entries, index } = navigator.state();
  return entries.slice(0, index + 1).some((entry) => entry.key === key);
}

/** Answers `none` to each presentation of `navigator` whose screen has left its stack (Back, a drag, Escape, a replace, a reset, the stack gone). */
function settlePresented(navigator: Navigator, gone = false): void {
  for (let i = presented.length - 1; i >= 0; i--) {
    const p = presented[i]!;
    if (p.navigator !== navigator || (!gone && inStack(navigator, p.key))) continue;
    presented.splice(i, 1);
    p.resolve(undefined);
  }
}

/**
 * `present(route)`: opens `route` in the stack in front (pushed, or its sheet) and answers with the value its screen completes with
 * (`complete(value)`), or `none` once the screen leaves the stack another way. A route the stack shows without opening an entry answers `none`
 * at once.
 */
export function navigationPresent<R>(route: R): Promise<unknown> {
  if (navigators.length === 0) return Promise.resolve(undefined);
  const navigator = front();
  const before = navigator.state();
  navigator.push(asRoute(route));
  const { entries, index } = navigator.state();
  const entry = entries[index];
  if (!entry || entry.key === before.entries[before.index]?.key) return Promise.resolve(undefined);
  return new Promise((resolve) => {
    presented.push({ navigator, key: entry.key, resolve });
  });
}

/**
 * `complete(value)`: the latest presented screen still open answers its `present` with `value` and closes, back to the screen under it. With
 * nothing presented it is `dismiss()`.
 */
export function navigationComplete<T>(value: T): void {
  const p = presented.pop();
  if (!p) {
    navigationBack();
    return;
  }
  p.resolve(value);
  const { entries, index } = p.navigator.state();
  const at = entries.findIndex((entry) => entry.key === p.key);
  if (at > 0 && at <= index) p.navigator.go(at - 1 - index);
  else if (at === index) p.navigator.back();
}

/** Forward to the screen Back left (a history keeps what is ahead until something is pushed). */
export function navigationForward(): void {
  front().go(1);
}

/** `delta` screens on the history: negative is back (`go(-2)`), positive forward; the history's ends stop it. */
export function navigationGo(delta: number): void {
  front().go(delta);
}

export function navigationCanGoBack(): boolean {
  return navigators.length > 0 && front().canGoBack();
}

export function navigationCanGoForward(): boolean {
  if (navigators.length === 0) return false;
  const { entries, index } = front().snapshot();
  return index < entries.length - 1;
}

/** The history of the navigator a bare call reaches, as plain data: what a host saves to draw the same screens again. */
export function navigationHistorySnapshot(): NavigationState {
  return front().snapshot();
}

export function navigationHref<R>(route: R): string {
  return routePath(asRoute(route));
}

/** Opens `route` in a new panel of the host (a Deck's): false when no panel's host has a way to. */
export function navigationOpenPanel<R>(route: R): boolean {
  return front().openPanel(entryPath(asRoute(route)));
}

/**
 * `NavigationLink(route) { content }`: a real link. An `<a>` whose `href` is the route's address (under the page's base), so the keyboard reaches
 * it (Tab, Enter) and the browser shows its address on hover. A plain click is a push on the stack the link is drawn in (the history's `pushState` for the page's stack, the
 * panel's own history in a panel: no reload); with `newPanel` it opens in a new panel of the host instead. A ⌘/Ctrl-click opens a new panel too when the host has a way
 * to (a Deck), else it is the browser's (a new tab). A middle click, Shift or Alt click, another button, or a `target` is left to the browser.
 * It is `aria-current="page"` while its address is the screen in front. Its look is a button's: a focus ring, and a small press scale and fade (`.bl-nav-link`).
 */
export function navigationLink<R>(
  route: Value<R>,
  content: Node,
  newPanel: Value<boolean> = false,
): Node {
  const link: BloomElement = el('a', 'bl-nav-link');
  const navigator = viewNavigator();
  let held!: R;
  bind(route, (value) => {
    held = value;
    link.setAttribute('href', navigationHref(value));
  });
  if (navigator)
    effect(() => {
      const { entries, index } = navigator.history();
      const front = entries[index];
      if (front && addressOf(front) === link.getAttribute('href'))
        link.setAttribute('aria-current', 'page');
      else link.removeAttribute('aria-current');
    });
  insert(link, content);
  link.addEventListener('click', (event) => {
    // A control in the link's content (a row's Follow, its ⋯) takes the click: the link neither pushes nor opens (`inner-press.ts`).
    if (yieldToInner(event, link)) return;
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.shiftKey ||
      event.altKey ||
      (link.getAttribute('target') ?? '_self') !== '_self'
    )
      return;
    const own = navigator ?? front();
    const elsewhere = $v(newPanel) || event.metaKey || event.ctrlKey;
    if (elsewhere && own.openPanel(entryPath(asRoute(held)))) return void event.preventDefault();
    // A modifier the host has no new panel for is the browser's (a new tab).
    if (event.metaKey || event.ctrlKey) return;
    event.preventDefault();
    own.push(asRoute(held));
  });
  return link;
}

let panels = 0;

/**
 * `NavigationPanel(id:, active:, …) { content }`: the stacks drawn in `content` keep a history of their own (an independent stack, Back and Forward, scroll places), so two
 * panels of one window navigate apart. Without one, a `NavigationStack` is the page's own, which the browser's history follows. The panel that is `active` is the one
 * the address bar shows and the browser's Back and Forward move; the others never touch the address. `history`, `onChange` and `source` are how a host (a Deck) saves
 * and restores a panel; `openPanel` is how a link opens a path in a new one.
 */
export function navigationPanel(
  id: string,
  active: (() => boolean) | undefined,
  source: string | undefined,
  state: (() => NavigationState | undefined) | undefined,
  onChange: ((state: NavigationState) => void) | undefined,
  openPanel: ((path: string) => void) | undefined,
  scroll: (() => Places | undefined) | undefined,
  onScroll: ((places: Places) => void) | undefined,
  content: () => Node,
): Node {
  const options: PanelOptions = {
    id,
    active: active ?? (() => true),
    source,
    state,
    onChange,
    openPanel,
    scroll,
    onScroll,
  };
  return $provide([[panelKey, options]], content);
}

/** What `NavigationStack` hands its stack: the value, or (the standard library's) a function that reads it where it is drawn. */
type Given<T> = T | (() => T);

/**
 * The stack: the front screen is drawn by `destination`, and drawn again only when the stack's front entry
 * changes. A screen pushed over another gets Back in its top toolbar (its `.title` made one) unless it
 * has its own (`.onBack`). With `tabs`, the stack's first screen is a tab's page, with the tab bar
 * (and `action`, the bar's primary action: the app's view, Bloom's FAB) under it; a pushed screen keeps the bar unless it asks for another mode
 * (`.bottomToolbar(.hidden)`, a full-screen route), as on Android and iOS. `sheets` are screens of the stack on the web, in place of the one
 * under it (kept, out of sight), at their address, with Back: as Expo Router's web stack draws a `presentation: 'modal'` screen (its web
 * `NativeStackView` shows the screen in front only; a transparent modal alone keeps the one under it in sight). Android and iOS present them
 * as their sheet; here, as there, the bar gives way while one is in front.
 *
 * `tabs` and `action` are read where they are drawn (the standard library hands functions that read them): a badge, a title, a picture or a
 * tab's route that changes (an unread count, the reader's language) changes that tab of the bar alone, and the stack, its screens and what
 * they hold stay. Nothing here reads them as the stack is built, so the computation that builds it never runs again for them.
 *
 * The stack's places (its root, each tab's page and each of `destinations`, the places an app's own sidebar or bar opens) are kept once shown, as a
 * tab navigator keeps its tabs: pushed again anywhere in the stack (Home pressed in the sidebar from Explore), a place is the screen it already is,
 * shown as it was left (its state, its data, where it was scrolled), never a new one with its skeleton.
 */
export function navigationRoot<R>(
  givenTabs: Given<readonly TabValue[]>,
  givenSheets: Given<readonly R[]>,
  givenAction: Given<Node | null | undefined>,
  destination: (route: R) => Node,
  givenDestinations: Given<readonly R[]> = [],
  givenRelated: Given<readonly R[]> = [],
  givenBeside: Given<readonly R[]> = [],
): Node {
  const tabsOf = $derive(() =>
    (typeof givenTabs === 'function' ? givenTabs() : givenTabs).map((tab) => ({
      ...tab,
      route: asRoute(tab.route),
    })),
  );
  /** The places the app's own navigation opens (`destinations:`), as they are now, read by no computation. */
  const destinationsNow = () =>
    untrack(() =>
      (typeof givenDestinations === 'function' ? givenDestinations() : givenDestinations).map(
        asRoute,
      ),
    );
  // The bar's action is a view the app built once (its FAB, whose glyph, label and press follow what they read by themselves): read untracked, so
  // nothing it reads as it is handed over builds the bar again.
  const actionOf = (): Node | undefined =>
    untrack(() => (typeof givenAction === 'function' ? givenAction() : givenAction) ?? undefined);
  /** The tabs as they are now, read by no computation (where the stack decides what a route's screen is). */
  const tabsNow = () => untrack(tabsOf);
  track();
  const parent = viewNavigator();
  const givenPanel = context()?.env?.get(panelKey.name);
  const options =
    givenPanel === undefined ? undefined : ($v(givenPanel) as PanelOptions | undefined);
  // A stack drawn inside another stack's screens (and no panel of its own) keeps its own history and leaves the address bar to the outer one.
  const nested = options === undefined && parent !== undefined;
  const panel = options !== undefined || nested;
  const id = options ? `panel:${options.id}` : nested ? `${parent!.id}/${++panels}` : 'page';
  const keyScope = options ? options.id : nested ? id : 'page';
  const { root } = installed();
  const rootEntry = (path: string): HistoryEntry => ({ key: `${keyScope}-0`, path });
  // The stack's root: the panel's source, else the app's root. A screen at the foot that is neither it nor a tab's page (nor a redirect, which is replaced
  // as soon as it appears) is away from the root: it has Back, which puts the root in its place, as the original's Back did on a page opened by its address.
  const rootPath = () => options?.source ?? entryPath({ kind: root });
  /** The stack's root or a tab's page: a place Back leads to, never one with a Back of its own, however many entries are under it. */
  const isTop = (entry: HistoryEntry): boolean =>
    entry.path === rootPath() || !!table?.tabs.some((tab) => tab.case === routeOfEntry(entry).kind);
  const awayFromRoot = ({ entries, index }: NavigationState): boolean => {
    const entry = entries[index];
    if (index > 0 || !entry || isTop(entry)) return false;
    return !redirectOf(routeOfEntry(entry));
  };

  let counter = 0;
  const entryOf = (route: Route, from: readonly HistoryEntry[]): HistoryEntry => {
    const [key, n] = freshKey(keyScope, from, counter);
    counter = n;
    return { key, path: entryPath(route), route };
  };

  /** A `beside:` route: a trailing companion of the screen that opened it where both fit (the beside sheet's panel), else pushed over it. */
  const isBeside = (route: Route) =>
    untrack(() => {
      const beside = typeof givenBeside === 'function' ? givenBeside() : givenBeside;
      return beside.some((item) => asRoute(item).kind === route.kind);
    });
  /** A route paired with the screen that opened it: `related:` (below it, or a sheet) or `beside:` (beside it, or pushed). */
  const isRelated = (route: Route) =>
    untrack(() => {
      const related = typeof givenRelated === 'function' ? givenRelated() : givenRelated;
      return related.some((item) => asRoute(item).kind === route.kind) || isBeside(route);
    });
  // A direct link has no opening screen. Its synthetic root is only a Back destination.
  // Give that entry a stable identity on the browser tape, including across a reload.
  const standalone = `${keyScope}-address`;
  // The history the stack starts from: the host's, else the panel's source, else (the page's stack) the one a reload saved, else what the address names.
  const startState = (): NavigationState => {
    const fallback = rootEntry(options?.source ?? entryPath({ kind: root }));
    const read = options?.state;
    const held = read === undefined ? undefined : untrack(read);
    if (held) return normalizeHistory(held, fallback);
    if (options || nested) return normalizeHistory({ entries: [], index: 0 }, fallback);
    const saved = savedPageTape();
    if (saved) return normalizeHistory(saved, fallback);
    const routes = stackAtAddress();
    const entries: HistoryEntry[] = [];
    for (const route of routes) {
      const entry = entryOf(route, entries);
      entries.push(entries.length > 0 && isRelated(route) ? { ...entry, key: standalone } : entry);
    }
    return normalizeHistory({ entries, index: entries.length - 1 }, fallback);
  };
  const [own, setOwn] = $signal<NavigationState>(startState());
  const controlled = options?.state !== undefined;
  // A controlled history is the host's: read it each time it changes, and keep what was asked for until the host has handed it back.
  let latest = untrack(own);
  const state: Getter<NavigationState> = controlled
    ? $derive(() => {
        const held = options!.state!();
        return normalizeHistory(
          held ?? { entries: [], index: 0 },
          rootEntry(options?.source ?? entryPath({ kind: root })),
        );
      })
    : own;
  effect(() => {
    latest = state();
  });
  const parentOf = ({ entries, index }: NavigationState) => {
    const detail = entries[index];
    if (
      index < 1 ||
      !detail ||
      (!panel && detail.key === standalone) ||
      !isRelated(routeOfEntry(detail))
    )
      return -1;
    let parent = index - 1;
    while (parent > 0) {
      const entry = entries[parent];
      if (!entry || !isRelated(routeOfEntry(entry))) break;
      parent--;
    }
    return parent;
  };
  /** Whether the screen in front is one of the stack's `sheets:` (a case is a sheet with any of its values). */
  const sheetInFront = (): boolean => {
    const { entries, index } = state();
    const front = entries[index];
    if (!front || index === 0) return false;
    const kind = routeOfEntry(front).kind;
    const sheets = typeof givenSheets === 'function' ? givenSheets() : givenSheets;
    return sheets.some((sheet) => asRoute(sheet).kind === kind);
  };
  /**
   * The kept screen of a place of the stack, wherever its entry is: a tab bar's page (by its case, whose values may change: the reader's own profile), the
   * stack's root and each of its `destinations` (by their address); none for any other route.
   */
  const placeOf = (route: Route, atFoot = false): string | undefined => {
    if (route.kind === NOT_FOUND) return undefined;
    const path = routePathInApp(route);
    // At the foot a tab's page is its case whatever its values; anywhere else its own address (another person's profile pushed is not the reader's tab).
    if (
      tabsNow().some(
        (tab) => tab.route.kind === route.kind && (atFoot || routePathInApp(tab.route) === path),
      )
    )
      return `foot:${route.kind}`;
    if (path === rootPath() || destinationsNow().some((place) => routePathInApp(place) === path))
      return `foot:${path}`;
    return undefined;
  };
  /**
   * The place each entry was drawn by, by its key: a replace keeps the entry's key (Clips following the reel in front, `/clips` to `/clips/<postId>`), and
   * the entry stays the place's at its new address.
   */
  const placed = new Map<string, string>();
  /** The route each place was last shown at: pushed again, a place comes back at the address it was left at (the reel in front, not Clips' first). */
  const placeRoute = new Map<string, Route>();
  /**
   * The screen that draws each entry up to the one in front, in order: an entry's own; one for a run of entries that are tabs of one screen (`@tab`), kept while
   * the stack moves between them (a replace in the run keeps it too: the run is named by where it starts); one for a run of entries of one `@reuse` case
   * (another address of it pushed over the screen in front is that screen, its values changed); and for a place of the stack (`placeOf`: a tab's page, the
   * root, a destination), wherever it is in the stack, that place's page, one for each, as a tab navigator keeps each of its tabs.
   */
  const screensOf = ({ entries, index }: NavigationState): string[] => {
    const ids: string[] = [];
    let before: string | undefined;
    let kindBefore: string | undefined;
    for (let at = 0; at <= index && at < entries.length; at++) {
      const route = routeOfEntry(entries[at]!);
      const screen = tabScreenOf(route);
      const key = entries[at]!.key;
      let place = placed.get(key);
      if (place === undefined) {
        place = placeOf(route, at === 0);
        if (place !== undefined) placed.set(key, place);
      }
      ids.push(
        place !== undefined
          ? place
          : screen !== undefined
            ? screen === before
              ? ids[at - 1]!
              : `${screen}#${at}`
            : route.kind === kindBefore && reuses(route.kind)
              ? ids[at - 1]!
              : `entry:${entries[at]!.key}`,
      );
      before = screen;
      kindBefore = route.kind;
    }
    return ids;
  };
  const screenAt = (state: NavigationState): string | undefined => screensOf(state)[state.index];
  const commit = (next: NavigationState) => {
    // Another tab of the screen in front: the screen stays (no transformation of the toolbars, whose screen is the same), and the entry is the one in front.
    const before = latest.entries[latest.index];
    const after = next.entries[next.index];
    const left = screenAt(latest);
    const sameScreen = before !== undefined && after !== undefined && left === screenAt(next);
    // The state is the stack's at once (what the next call reads); the screen it draws changes as a transformation of the toolbars (`morph.ts`).
    latest = next;
    // A presented screen that left the stack answers its `present` with none.
    if (presented.length > 0) settlePresented(navigator);
    // A tab bar's page left keeps the place of the entry it was drawn for, and chosen again (drawn for a new entry) it comes back to it.
    if (left?.startsWith('foot:') && before !== undefined) footEntry.set(left, before.key);
    const id = screenAt(next);
    const was = id === undefined ? undefined : footEntry.get(id);
    if (was !== undefined && after !== undefined && was !== after.key) {
      places.carry(was, after.key);
      footEntry.set(id!, after.key);
    }
    // What the history dropped (a push drops what was ahead) takes its places with it, but for the place each tab bar's page was left at.
    places.keep([...next.entries.map((entry) => entry.key), ...footEntry.values()]);
    const held = new Set(next.entries.map((entry) => entry.key));
    for (const key of placed.keys()) if (!held.has(key)) placed.delete(key);
    const apply = () => {
      if (!controlled) setOwn(next);
      options?.onChange?.(serializeHistory(next));
      syncPathname();
    };
    // A navigation that asked for a sweep turns behind it where one can play (`sweep.ts`), else as any other.
    const turn = asked;
    asked = undefined;
    // A related route has its own presentation. Morphing the toolbar of its still-visible
    // parent into the child's would make the parent's controls jump across panels.
    const change = sameScreen || pair || parentOf(next) >= 0 ? apply : () => morph(apply);
    if (sameScreen) drawn = after.key;
    const show = () => {
      if (turn) sweepOr(apply, turn, change, () => latest === next);
      else change();
    };
    // The screen it opens is drawn whole from its first frame: a split web build's screen whose code has not come yet is waited for (the
    // screen in front stays, the stack `aria-busy`), and a later change of screen in the meantime is the one drawn.
    const mine = ++commits;
    host.removeAttribute('aria-busy');
    const loading = after === undefined ? undefined : routeViewsLoading(routeOfEntry(after).kind);
    if (!loading) {
      show();
      return;
    }
    host.setAttribute('aria-busy', 'true');
    let waited = false;
    const ready = () => {
      if (waited) return;
      waited = true;
      clearTimeout(limit);
      if (mine !== commits) return;
      host.removeAttribute('aria-busy');
      show();
    };
    const limit = setTimeout(ready, VIEWS_WAIT_MS);
    loading.then(ready, ready);
  };
  /** The changes of screen asked for: a change waiting for its screen's code is drawn only if none came after it. */
  let commits = 0;

  const screens = el('div', 'bl-navigation-screens');
  defineStackHost();
  const host = el(STACK_HOST as 'div', 'bl-navigation-stack') as BloomElement;
  host.setAttribute('data-navigation', id);
  const announcer = el('div', 'bl-sr-only');
  announcer.setAttribute('role', 'status');
  announcer.setAttribute('aria-live', 'polite');
  announcer.setAttribute('aria-atomic', 'true');
  // Where each screen was left, by the entry that draws it: written back when it is drawn again (`scroll-restoration.ts`).
  const places = scrollPlaces(panel ? keyScope : undefined, {
    places: options?.scroll,
    changed: options?.onScroll,
  });
  /** The entry in front: the one whose place is kept when it is left. */
  let drawn: string | undefined;
  /**
   * The screens the stack holds, by `screensOf`: the one in front and each one under it, kept as they were (the same nodes, their state, what they read and where they
   * were scrolled) and out of sight while they are covered, as a native stack keeps them; with a tab bar, each tab's page once it has been shown.
   */
  const kept = new Map<string, Kept>();
  /** The screen in front, by `screensOf`, and the entry it was last shown for. */
  let shown: string | undefined;
  let shownEntry: string | undefined;
  /** How each kept screen is told the route of the entry it shows (`liveRoute`), by `screensOf`. */
  const follows = new Map<string, (route: Route) => void>();
  /** The entry each tab bar's page was last drawn for: where its place was left. */
  const footEntry = new Map<string, string>();
  /** The front screen's box: where its place is read from and written to. */
  const frontBox = (): HTMLElement | null => (shown && kept.get(shown)?.box) || null;
  const addressOfFront = () => addressOf(latest.entries[latest.index]!);
  let pair: { primary: Kept; key: string; release: () => void } | undefined;

  const navigator: Navigator = {
    id,
    panel,
    active: () => (options ? options.active() : true),
    history: state,
    state: () => latest,
    path: addressOfFront,
    snapshot: () => serializeHistory(latest),
    stack: () => {
      const { entries, index } = state();
      return entries.slice(0, index + 1).map(routeOfEntry);
    },
    leave: () => {
      if (pair) places.leave(pair.primary.box, pair.key);
      places.leave(frontBox(), drawn);
    },
    scrollToTop: () => scrollScreenToTop(frontBox()),
    scrollTo: (id) => scrollScreenToRow(frontBox(), id),
    settle: () => {
      const box = frontBox();
      if (box && drawn !== undefined) places.enter(box, drawn, true);
    },
    push(given) {
      if (isRelated(given)) {
        // A Deck column's split stacks its detail under it; a `beside:` route is the column's own companion or push instead.
        if (!isBeside(given) && openDeckDetail(made, entryPath(given))) return;
        // Choosing another detail on the same visible parent changes its one companion.
        if (pair) {
          if (entryPath(given) !== addressOfFront()) navigator.replace(given);
          return;
        }
      }
      let route = given;
      // A place of the stack comes back at the address it was left at (Clips at the reel in front): another address of its case it showed last.
      const place = placeOf(route);
      const last = place === undefined ? undefined : placeRoute.get(place);
      if (last && last.kind === route.kind) route = last;
      // That place in front already, at that address: nothing to go to.
      const here = latest.entries[latest.index];
      if (
        place !== undefined &&
        place === shown &&
        here &&
        entryPath(routeOfEntry(here)) === entryPath(route)
      )
        return;
      navigator.leave();
      const entry = entryOf(route, latest.entries);
      // The entry is that place's, at whichever address of its case it comes back to.
      if (place !== undefined) placed.set(entry.key, place);
      commit(pushed(latest, entry));
      urlPush(navigator);
    },
    replace(route) {
      navigator.leave();
      // Another address of the case in front is the same entry at its new address: its screen stays and reads the new values (Clips following the
      // reel in front), its place stays, nothing is drawn again. Another case is a new entry, and a new screen.
      const here = latest.entries[latest.index];
      const same =
        here !== undefined && route.kind !== NOT_FOUND && routeOfEntry(here).kind === route.kind;
      const entry = same
        ? { key: here.key, path: entryPath(route), route }
        : entryOf(route, latest.entries);
      commit(replaced(latest, entry));
      urlReplace(navigator);
    },
    back() {
      if (latest.index > 0) navigator.go(-1);
      else if (awayFromRoot(latest)) navigator.replace(routeOfPath(rootPath()) ?? { kind: root });
    },
    canGoBack: () => latest.index > 0 || awayFromRoot(latest),
    go(delta) {
      const next = moved(latest, delta);
      if (next === latest) return;
      navigator.leave();
      // The page's stack goes through the browser (its own tape is the stack's), whose `popstate` brings it here; a panel moves on its own.
      if (urlGo(navigator, next.index - latest.index)) return;
      commit(next);
      urlReplace(navigator);
    },
    reset(route) {
      navigator.leave();
      commit({ entries: [entryOf(route, [])], index: 0 });
      urlReplace(navigator);
    },
    restore(next) {
      navigator.leave();
      // The browser went to an entry of this very history (Back, Forward): the place moves and what is ahead is kept, so Forward still has somewhere to go.
      const at = latest.entries.findIndex((entry) => entry.key === next.entries[next.index]?.key);
      if (at >= 0) commit({ entries: latest.entries, index: at });
      else commit(normalizeHistory(next, rootEntry(entryPath({ kind: root }))));
    },
    move(delta) {
      const next = moved(latest, delta);
      if (next === latest) return;
      navigator.leave();
      commit(next);
    },
    open(path) {
      const named = routeOfPath(withoutBase(path));
      navigator.leave();
      const route = named ?? { kind: NOT_FOUND, path };
      commit(pushed(latest, entryOf(route, latest.entries)));
    },
    openPanel(path) {
      if (!options?.openPanel) return false;
      options.openPanel(path);
      return true;
    },
  };
  navigators.push(navigator);
  hosts.set(host, navigator);
  const unregister = registerUrlClient(navigator);
  // The page's stack writes where it starts into its browser entry (a reload comes back to it); a panel does once it is the active one.
  effect(() => {
    if (navigator.active())
      untrack(() => {
        urlSeed(navigator, latest.entries.map(addressOf));
        urlReplace(navigator);
      });
    // The owner of the address may have changed (a panel became the active one): `pathname` is its screen's.
    untrack(syncPathname);
  });
  const hide = () => {
    if (pair) places.leave(pair.primary.box, pair.key);
    places.persist(frontBox(), drawn);
  };
  // The page is going away (a reload, a closed tab) or hidden (a phone's browser may never say `pagehide`): the place of the screen in front is written once.
  const hidden = () => {
    if (globalThis.document?.visibilityState === 'hidden') hide();
  };
  globalThis.addEventListener?.('pagehide', hide);
  globalThis.document?.addEventListener('visibilitychange', hidden);
  onCleanup(() => {
    globalThis.removeEventListener?.('pagehide', hide);
    globalThis.document?.removeEventListener('visibilitychange', hidden);
    unregister();
    settlePresented(navigator, true);
    navigators.splice(navigators.indexOf(navigator), 1);
    if (used === navigator) used = undefined;
    // With no stack left to own the address, the pathname is said once whatever is built in this one's place is (a region building the
    // stack again disposes it first): written now, it would be `/` for a moment and back, and what reads it would build the stack again,
    // for ever.
    if (urlOwner()) syncPathname();
    else queueMicrotask(syncPathname);
    pair?.release();
    for (const screen of kept.values()) screen.dispose();
    kept.clear();
    follows.clear();
  });

  // What each screen asks of the app's bottom toolbar (`.bottomToolbar(mode)`, its own bar: `bottom-toolbar-mode.ts`), by `screensOf`, and the
  // slot of the screen in front: what the stack's tab bar follows, and what it publishes for a bar the app draws itself (a panel's stack
  // speaks for its panel only, never for the app's toolbar).
  const slots = new Map<string, ToolbarSlot>();
  const [frontSlot, setFrontSlot] = $signal<ToolbarSlot | undefined>(undefined);
  const declared = $r(() => frontSlot()?.current());
  const themeSource = $r(() => frontSlot()?.themeSource());
  const closeSearch = () => untrack(frontSlot)?.closeSearch();
  if (!panel) onCleanup(publishStackMode(declared, closeSearch, themeSource));
  const made = context();
  let placeBefore = untrack(() => state().index);
  let first = true;
  /** Builds the screen of the entry in front, in a box of its own at the end of the stack's (the front screen is the last one built). */
  const build = (
    id: string,
    entries: readonly HistoryEntry[],
    index: number,
    direction: string,
    related = false,
  ): Kept => {
    const here = entries[index]!.key;
    const front = routeOfEntry(entries[index]!);
    // The screen is handed a live route (`liveRoute`): when it stays for another address of its case, the values it reads are the new ones.
    const [current, setCurrent] = $signal(front);
    follows.set(id, (next) => {
      if (entryPath(next) !== entryPath(untrack(current))) setCurrent(next);
    });
    const draw = () =>
      front.kind === NOT_FOUND
        ? notFoundScreen(String(front.path ?? ''))
        : destination((plainRoutes() ? front.kind : liveRoute(front.kind, current)) as R);
    // A screen with a screen under it gets Back, and so does one at the foot that is not the stack's root (`awayFromRoot`): every top toolbar drawn
    // in it takes it, so the one that is drawn has it, whichever level of the screen's own view declared that toolbar. Every view in it reads its
    // stack from the environment (`NavigationLink`), and whether its screen is the one in front (`.onScreenFocus`, `keepAlive`).
    const slot = toolbarSlot();
    slots.set(id, slot);
    const local: RelatedSheetHost = {
      present(box, compact, dismiss, beside, source) {
        // The entry key can change in place as a pager replaces its URL.
        const primary = {
          box: screen.box,
          get key() {
            return drawn ?? here;
          },
        };
        places.leave(primary.box, primary.key);
        const release = presentRelated(
          host,
          screens,
          primary,
          { box, key: `${id}:local` },
          places,
          dismiss,
          made,
          compact,
          beside,
          source,
        );
        return () => {
          const visible = !primary.box.hidden && primary.box.isConnected;
          if (visible) places.leave(primary.box, primary.key);
          release();
          box.remove();
          if (visible) places.enter(primary.box, primary.key, true);
        };
      },
    };
    const given: (readonly [EnvironmentKey<unknown>, Value<unknown>])[] = [
      [relatedSheetHost, local],
      [navigatorKey as EnvironmentKey<unknown>, navigator],
      [environmentValues.bottomToolbarSlot, slot],
    ];
    // The root and a tab's page take none, even pushed again over other screens (a sidebar's Home pressed from a post): the browser's own Back still goes there.
    // A `beside:` route is a pushed screen where there is no room for its opener, and keeps its Back beside it too: Back returns to the opener.
    if (related && isBeside(front))
      given.push([environmentValues.navigationBack, () => navigator.back()]);
    else if (related) given.push([environmentValues.sheetDismiss, () => navigator.back()]);
    else if ((index > 0 && !isTop(entries[index]!)) || awayFromRoot({ entries, index }))
      given.push([environmentValues.navigationBack, () => navigator.back()]);
    // The screen's own box is a `bl-navigation-screens` too: what the stack's rules say of the screen in the screens' box holds for it in its own. It is its
    // own root, not the stack's computation's: it lives as long as it is in the stack, whatever is drawn over it.
    const screen = keepAlive(screens, 'bl-navigation-screens bl-navigation-screen', made, () =>
      $provide(given, draw),
    );
    // How the screen came: forward (a push, a forward), back, or in its place; it fades in (`nodes.css`), and on the first one nothing moves.
    if (direction !== 'none') screen.box.setAttribute('data-direction', direction);
    // A redirecting case has had its screen drawn (the app's effect on it runs); now its entry is replaced, as expo-router's `Redirect` does: no new entry anywhere.
    const sent = redirectOf(front);
    if (sent)
      queueMicrotask(() => {
        if (latest.entries[latest.index]?.key === here) navigator.replace(sent);
      });
    return screen;
  };
  /** The screens of the stack as it is now: the one in front shown (built, or uncovered as it was left), the ones under it covered, the ones that left it gone. */
  const show = (now: NavigationState): void => {
    const { entries, index } = now;
    const ids = screensOf(now);
    const id = ids[index]!;
    drawn = entries[index]!.key;
    if (id.startsWith('foot:')) placeRoute.set(id, routeOfEntry(entries[index]!));
    const parentIndex = parentOf(now);
    const parentId = ids[parentIndex];
    if (pair && id !== shown) {
      pair.release();
      if (
        pair.primary !== kept.get(id) &&
        pair.primary !== (parentId ? kept.get(parentId) : undefined)
      )
        pair.primary.cover();
      pair = undefined;
    }
    // What left the stack (Back, a replace, a reset) goes with everything it drew; a tab's page stays, as the tab does.
    const stays = new Set(ids);
    for (const [held, screen] of kept)
      if (!stays.has(held) && !held.startsWith('foot:')) {
        kept.delete(held);
        follows.delete(held);
        slots.delete(held);
        if (shown === held) shown = undefined;
        screen.dispose();
      }
    // The screen in front reads the route of the entry in front: a screen that stays for another address of its case (a replace, `@reuse`) has its values
    // changed in place.
    follows.get(id)?.(routeOfEntry(entries[index]!));
    if (id === shown) {
      const moved = shownEntry !== drawn;
      shownEntry = drawn;
      placeBefore = index;
      // Another entry drawn by the screen in front (`@reuse`): it is put where that entry was left, the top for a new one, as its content comes. Another tab of
      // the screen in front (`TabContent` draws the tab, and puts it in place), a tab bar's page and a replace (the same entry) stay as they are.
      if (moved && id.startsWith('entry:')) {
        const box = kept.get(id)?.box;
        if (box) places.enter(box, drawn);
      }
      return;
    }
    shownEntry = drawn;
    const direction = first
      ? 'none'
      : index > placeBefore
        ? 'forward'
        : index < placeBefore
          ? 'back'
          : 'replace';
    placeBefore = index;
    const leaving = shown === undefined ? undefined : kept.get(shown);
    if (leaving && shown !== parentId) leaving.cover();
    shown = id;
    let screen = kept.get(id);
    if (screen) {
      // A screen kept under the one that left is in sight again as it was left: the same nodes, nothing drawn or read again, no motion, and where it was scrolled to before
      // the page is painted.
      screen.uncover();
      if (!parentId) places.enter(screen.box, drawn, true);
    } else {
      screen = build(id, entries, index, direction, !!parentId);
      kept.set(id, screen);
      if (!parentId) places.enter(screen.box, drawn);
    }
    if (parentId) {
      let primary = kept.get(parentId);
      if (!primary) {
        primary = build(parentId, entries, parentIndex, 'none');
        kept.set(parentId, primary);
      } else if (primary.box.hidden) primary.uncover();
      const key = entries[parentIndex]!.key;
      const opener = primary;
      // A `beside:` route: the trailing companion where both fit (the beside sheet's panel), else pushed over its opener (never a sheet).
      const beside = isBeside(routeOfEntry(entries[index]!));
      pair = {
        primary,
        key,
        release: presentRelated(
          host,
          screens,
          { box: primary.box, key },
          { box: screen.box, key: drawn },
          places,
          () => navigator.back(),
          made,
          undefined,
          beside,
          undefined,
          beside ? { cover: () => opener.cover(), uncover: () => opener.uncover() } : undefined,
        ),
      };
    }
    // A shell owns one footer spanning its main column. Only its front entry may
    // publish there, even while the opener stays visible in the upper card.
    setFrontSlot(slots.get(id));
    if (!first) arrived(host, announcer, screen.box, screen.focus);
    first = false;
  };
  effect(() => {
    const now = state();
    untrack(() => show(now));
  });
  host.appendChild(announcer);
  host.appendChild(screens);
  // The shell may move this stack between layouts: it comes back where it was scrolled to.
  onCleanup(keepPlace(host));
  if (!panel) onCleanup(keepPanelFrame(host));
  // The tab bar: built for the tabs' shape (how many, their glyphs, whether one is a picture, the action's), and only the bar again when that
  // changes; each tab's title, badge, picture and route follow the tabs where the bar draws them.
  const shape = $derive(() => {
    return `${tabsOf()
      .map((tab) => `${tab.icon}${tab.picture != null ? '@' : ''}`)
      .join('|')}`;
  });
  let bar: BloomElement | undefined;
  effect(() => {
    shape();
    untrack(() => {
      // A bar drawn again keeps the look the stack's `.tabBarStyle` gave the one before it.
      const look = bar?.dataset.appearance;
      bar?.remove();
      bar = undefined;
      host.classList.remove('bl-navigation-tabs', 'bl-tabs-bare');
      rootChanged();
      if (tabsOf().length === 0) return;
      const made = tabBar(tabsOf, actionOf, navigator);
      if (look) (made.$own?.style as ((style: string) => void) | undefined)?.(look);
      // The one toolbar follows the screen in front: what it asks, else the tabs, on a screen pushed over a tab's page as on the page (a
      // post's detail, a profile); a full-screen route asks for `.hidden` itself. A sheet of the stack in front hides it, as Android's
      // and iOS's sheet covers it.
      ownCall(made, 'mode', [
        {
          declared,
          themeSource,
          fallback: () => (sheetInFront() ? HIDDEN : TABS),
          closeSearch,
        } satisfies BarModeSource,
      ]);
      host.classList.add('bl-navigation-tabs');
      host.appendChild(made);
      bareTabBar(made);
      bar = made;
    });
  });
  return host;
}

/**
 * A screen has come in: its title is said to a screen reader (a live region of the stack), and the focus goes to it when the person was in this stack (or in no
 * control at all: the link they pressed is gone), so the next Tab starts from the new screen, not from a place that was drawn away. Focus in another panel, or in
 * a field outside the stack, stays where it is.
 */
function arrived(
  host: HTMLElement,
  announcer: HTMLElement,
  box: HTMLElement,
  left: Element | null,
): void {
  queueMicrotask(() => {
    const screen = box.firstElementChild as HTMLElement | null;
    if (!screen) return;
    const title =
      screen
        .querySelector('.bl-top-toolbar-title-text, h1, [role="heading"]')
        ?.textContent?.trim() ?? '';
    announcer.textContent = title;
    const focused = document.activeElement;
    if (focused && focused !== document.body && !host.contains(focused)) return;
    // A kept screen gets the focus back where it was when it was covered (the link that opened the screen that left), as a native stack's does.
    if (left instanceof HTMLElement && left.isConnected && box.contains(left)) {
      left.focus({ preventScroll: true });
      return;
    }
    if (!screen.hasAttribute('tabindex')) screen.setAttribute('tabindex', '-1');
    screen.focus({ preventScroll: true });
  });
}

/**
 * A `TabContent` kept across the runs of the computation that draws it, by that computation (`currentOwner`): a run that draws it again with another
 * value (a strip's choice), or with another route of the same screen (the stack hands a kept screen its route live), is the same view, as SwiftUI and
 * Compose keep a view by its place.
 */
interface KeptTabs {
  readonly box: Node;
  /** The screen whose route tabs it draws (`tabScreenOf`), none for a value's tabs. */
  readonly screen: string | undefined;
  /** The value in front now (a route's tabs follow the stack instead). */
  show(value: unknown): void;
  /** Drawn by the run of its computation under way: false from the moment it runs again until that run draws it again. */
  claimed: boolean;
  /** Lets go of every tab it drew. */
  dispose(): void;
}
const keptTabs = new WeakMap<object, KeptTabs>();

/** Keeps `tabs` until the run after this one of `host` (the computation running now) draws no `TabContent`, or `host` is disposed. */
function keepFor(host: object, tabs: KeptTabs): void {
  onCleanup(() => {
    tabs.claimed = false;
    queueMicrotask(() => {
      if (tabs.claimed) return;
      if (keptTabs.get(host) === tabs) keptTabs.delete(host);
      tabs.dispose();
    });
  });
}

/**
 * `TabContent(of: route) { tab in … }`: the tab in front of a tabs screen (`@tab`). The stack keeps that screen while it moves between its tabs, and this
 * draws `content` for the route in front. `TabContent(of: value) { key in … }` with a value that is no route (a feed's key, a filter) is the same for a
 * screen's own tabs: drawn again with another value (the strip's choice), it draws `content` for it. Each tab's page is kept once it has been drawn
 * (`keepAlive`), as a tab navigator keeps its tabs: another tab chosen covers it (out of the layout and of the accessibility tree, its videos paused, its
 * views and what they read as they were), and choosing it again (its strip, Back, Forward) shows it as it was left: nothing drawn or read again, no
 * `.task` run again, no skeleton; `.onScreenFocus` in it runs each time it is the tab shown. What the tab shares with the others stays where it is: a
 * view the screen around the tabs built once and hands to each tab (a profile's summary and strip at the head of each tab's list) is one node, which the
 * tab shown holds (a kept tab gets it back where it was). The switch is at once, in the flush that chose the tab: the tab leaving is covered and the one
 * chosen is in its place in the same frame (a tab drawn the first time shows its skeleton there), with no motion: a fade or a slide of the tab would
 * move the head and the strip a screen draws in each tab too, and the whole screen would flicker; only the tab's own content changes. While the head
 * is in sight the page stays where it is; under a pinned strip each tab opens at the strip, and a kept tab where it was left (`tab-transition.ts`).
 */
export function navigationTabContent<R>(route: R, content: (route: R) => Node): Node {
  const navigator = viewNavigator();
  const given = asRoute(route);
  const screen = tabScreenOf(given);
  // A route's tab is a case with `@tab` (in an app whose routes hold no values, a name is the case it names); any other value is a tab of the view's own.
  const routed = screen !== undefined && (typeof route === 'object' || plainRoutes());
  const host = currentOwner();
  // The run before drew it: the same view, now with this value or route. (One that is claimed already is another `TabContent` of this same run; one of
  // another screen, another profile's tabs, is not this one.)
  const kept = host ? keptTabs.get(host) : undefined;
  if (kept && !kept.claimed && kept.screen === (routed ? screen : undefined)) {
    kept.claimed = true;
    keepFor(host as object, kept);
    kept.show(route);
    return kept.box;
  }
  // A Group's box (`bl-group-contents`, `display: contents`): the stack around it lays the tab out as its own child, and a tab that fills the width
  // makes the stacks around the box as wide as they are offered (`widen`), so a tab is drawn across the screen's column whatever it holds. Each page's
  // box is one too.
  const box = el('div', 'bl-tab-content bl-group-contents') as BloomElement;
  const made = context();
  const inside = made?.env?.get(screenActiveKey.name) as Value<boolean | undefined> | undefined;
  /** The tabs drawn so far, by their key (a route's address, a value's text); where each was left; the tab in sight. */
  const pages = new Map<string, Kept>();
  const tops = new Map<string, number>();
  let current: { readonly path: string; readonly page: Kept; readonly depth: number } | undefined;
  /**
   * The views every tab shares, learned from a tab taking them from the one before: they never move. Until the first move has shown which they are,
   * every view is taken for one (only the coming tab's own parts move once they are known).
   */
  let shared: WeakSet<Element> | undefined;
  const isShared = (part: Element): boolean => shared?.has(part) ?? true;

  const drawn = (path: string, tab: unknown): Kept => {
    let page = pages.get(path);
    if (page) page.uncover();
    else {
      page = keepAlive(
        box,
        'bl-group-contents bl-tab-page',
        made,
        () => content((routed && plainRoutes() ? (tab as Route).kind : tab) as R),
        inside,
      );
      pages.set(path, page);
    }
    return page;
  };

  /**
   * How each kept tab had the views every tab shares (their attributes: a list pins its strip with one, `data-sticky`), to give them back as they were: the
   * list of a tab shown since may have changed them, or taken them back as its rows went.
   */
  const looks = new WeakMap<Kept, Map<Element, (readonly [string, string])[]>>();
  /** The largest of the shared views in `box`. */
  const sharedIn = (box: Element): Element[] =>
    [...box.querySelectorAll('*')].filter(
      (part) => isShared(part) && !(part.parentElement && isShared(part.parentElement)),
    );
  const remember = (page: Kept, parts: readonly Element[]) => {
    const held = new Map<Element, (readonly [string, string])[]>();
    for (const part of parts)
      held.set(
        part,
        [...part.attributes].map((a) => [a.name, a.value] as const),
      );
    looks.set(page, held);
  };
  const giveBack = (page: Kept) => {
    for (const [part, attributes] of looks.get(page) ?? []) {
      if (!page.box.contains(part)) continue;
      for (const { name } of [...part.attributes])
        if (!attributes.some(([held]) => held === name)) part.removeAttribute(name);
      for (const [name, value] of attributes)
        if (part.getAttribute(name) !== value) part.setAttribute(name, value);
    }
  };

  /** The tab at `path` in place of the one in sight, at once and at its place: nothing fades or slides, so only the tab's own content changes. */
  const show = (path: string, tab: unknown) => {
    const depth = routed && navigator ? navigator.history().index : 0;
    if (!current) {
      current = { path, page: drawn(path, tab), depth };
      return;
    }
    if (current.path === path) return;
    const leaving = current;
    const scroller = scrollerOf(box);
    const top = scroller.scrollTop;
    const dock = stackHeldAt(leaving.page.box, scroller);
    const docked = dock !== undefined && top >= dock - 1;
    tops.set(leaving.path, top);
    const before = new WeakSet<Element>(leaving.page.box.querySelectorAll('*'));
    if (shared) remember(leaving.page, sharedIn(leaving.page.box));
    leaving.page.cover();
    const page = drawn(path, tab);
    current = { path, page, depth };
    // What the coming tab took from the one before is what every tab shares: the largest of those views, and all that is in them.
    const taken = new WeakSet<Element>();
    for (const part of page.box.querySelectorAll('*'))
      if (before.has(part)) {
        taken.add(part);
        for (const inner of part.querySelectorAll('*')) taken.add(inner);
      }
    const learned = shared === undefined;
    shared = taken;
    // The first move shows which views are shared: the tab before had them as they are now.
    if (learned) remember(leaving.page, sharedIn(page.box));
    // A kept tab has the shared views back as it had them.
    giveBack(page);
    // Under a pinned strip the tab opens at the strip, or where it was left below it; with the head in sight nothing moves.
    // A tab whose list starts from its end (a conversation, `.defaultScrollAnchor(.bottom)`) opens at its end.
    const anchored = page.box.querySelector(".bl-vlist[data-anchor='bottom']");
    if (anchored) holdListEnd(anchored);
    else if (docked) {
      const at = stackHeldAt(page.box, scroller) ?? dock;
      scrollTo(scroller, Math.max(at, tops.get(path) ?? at));
    } else scrollTo(scroller, top);
    // A detail inside a tabs layout never leaves this screen, so arrived() does not run.
    // Restore its opener on Back only. A tab strip or a field outside the page keeps focus.
    const opener = page.focus;
    if (depth < leaving.depth && opener instanceof HTMLElement) {
      queueMicrotask(() => {
        if (current?.page !== page || !opener.isConnected || !page.box.contains(opener)) return;
        const focused = document.activeElement;
        if (!focused || focused === document.body || leaving.page.box.contains(focused))
          opener.focus({ preventScroll: true });
      });
    }
    coveredChanged();
  };

  // What follows the stack lives as long as the view, not as long as the run that drew it (a kept view outlives that run).
  let follow: (() => void) | undefined;
  const dispose = () => {
    follow?.();
    for (const page of pages.values()) page.dispose();
    pages.clear();
  };
  const tabs: KeptTabs = {
    box,
    screen: routed ? screen : undefined,
    claimed: true,
    dispose,
    show: () => {},
  };

  if (!routed) {
    // A value's tabs: the value is the tab, its text the key. Drawn again by the computation around it with another value, this is kept (the run
    // finds it by that computation) and shows the tab for it.
    const keyOf = (value: unknown) => String(value);
    show(keyOf(route), route);
    tabs.show = (value) => show(keyOf(value), value);
  } else {
    // The route in front while it is a tab of this screen; the last one otherwise (the screen is leaving, and draws what it drew until it is gone).
    let shown: Route = given;
    follow = ownerRoot(
      (stop) => {
        const front = $derive(() => {
          if (!navigator) return entryPath(given);
          const { entries, index } = navigator.history();
          const entry = entries[index];
          const at = entry && routeOfEntry(entry);
          if (at && tabScreenOf(at) === screen) shown = at;
          return entryPath(shown);
        });
        effect(() => {
          const path = front();
          untrack(() => show(path, shown));
        });
        return stop;
      },
      true,
      made,
    );
  }
  // Kept for the next run of the computation that drew it; let go once a run draws none, or with that computation.
  if (host && !keptTabs.has(host)) {
    keptTabs.set(host, tabs);
    keepFor(host, tabs);
  } else onCleanup(dispose);
  return box;
}

/**
 * `Redirect(to: "/login")`: draws nothing and, once it has appeared, puts the route the path names in place of the screen in front of the stack it is drawn in
 * (expo-router's `Redirect`); with no stack, the browser's location. It runs before a `@redirect` case's own replacement, which then finds its entry gone.
 */
export function $redirect(to: Value<string>): Node {
  const stack = viewNavigator();
  const node = el('div', 'bl-redirect');
  node.hidden = true;
  queueMicrotask(() => {
    const path = String($v(to));
    const navigator = stack ?? (navigators.length > 0 ? front() : undefined);
    if (navigator) navigator.replace(routeOfPath(withoutBase(path)) ?? { kind: NOT_FOUND, path });
    else navigateTo(path, undefined, { replace: true });
  });
  return node;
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

/**
 * The tab bar: a tab is the stack's one screen, so choosing it replaces the page (and the address). It is built for the tabs as they are (their
 * number and glyphs); each tab's title, badge, picture and route are read from `tabs` where the bar draws them, so a change of one is that tab's.
 */
/**
 * The scrollers of the screen in `box` that are scrolled away from their top (its own boxes that scroll, else the document it flows in), taken back to
 * it smoothly: whether there was one.
 */
function scrollScreenToTop(box: HTMLElement | null): boolean {
  if (!box) return false;
  const own = [...box.querySelectorAll<HTMLElement>('.bl-scroll, .bl-vlist')].filter((view) =>
    /auto|scroll/.test(getComputedStyle(view).overflowY),
  );
  const page = (box.ownerDocument.scrollingElement ??
    box.ownerDocument.documentElement) as HTMLElement;
  const away = [...own, page].filter((view) => view.scrollTop >= 1);
  for (const view of away) {
    if (typeof view.scrollTo === 'function') view.scrollTo({ top: 0, behavior: 'smooth' });
    else view.scrollTop = 0;
  }
  return away.length > 0;
}

/**
 * The list of the screen in `box` that holds the row `id` taken to it (`scrollListToRow`): its lists in sight first (a tab `TabContent` keeps out of
 * sight is `hidden`), then the others. Whether one holds it.
 */
function scrollScreenToRow(box: HTMLElement | null, id: string): boolean {
  if (!box) return false;
  const lists = [...box.querySelectorAll<HTMLElement>('.bl-vlist')];
  const kept = (list: HTMLElement) => list.closest('[hidden]') !== null;
  for (const list of [...lists.filter((l) => !kept(l)), ...lists.filter(kept)]) {
    if (scrollListToRow(list, id)) return true;
  }
  return false;
}

function tabBar(
  tabs: Getter<readonly TabValue[]>,
  action: () => Node | undefined,
  navigator: Navigator,
): BloomElement {
  const icon = (name: string) => glyphs[name] ?? glyphs.info ?? ['', undefined];
  const bar = BottomBar(
    ...untrack(tabs).map((tab, i) => {
      const [line, filled] = icon(tab.icon);
      const now = () => tabs()[i] ?? tab;
      // `icon: "avatar"` names no glyph: Bloom's empty avatar in its place, until `.avatar(…)` gives it a picture.
      const picture =
        tab.picture != null || tab.icon === 'avatar'
          ? $r(() => now().picture ?? (tab.icon === 'avatar' ? {} : undefined))
          : undefined;
      return barTab(
        $r(() => now().title),
        $r(() => now().route.kind),
        line,
        filled ?? line,
        $r(() => now().marker),
        picture,
      );
    }),
  );
  /** The tab whose page is in front (a tab's page pushed over other screens is its kept page), else the tab at the stack's foot. */
  const selectedOf = (stack: readonly Route[]): string => {
    const front = stack[stack.length - 1];
    const own = front && untrack(tabs).some((tab) => tab.route.kind === front.kind);
    return (own ? front : stack[0])?.kind ?? '';
  };
  (bar.$own?.selection as (binding: unknown) => void)([
    $derive(() => selectedOf(navigator.stack())),
    (kind: string) => {
      const tab = untrack(tabs).find((tab) => tab.route.kind === kind);
      if (!tab) return;
      // The tab in front pressed again at its page (as Android's bar does): scrolled down, it goes back to its top; at its top it is the screen's reselect
      // (`Tab.onReselect`: read again), never a reset that changes nothing. Pressed over a screen pushed on its page, it pops to that page (the reset).
      const stack = untrack(() => navigator.stack());
      if (stack[stack.length - 1]?.kind === kind) {
        if (navigator.scrollToTop()) return;
        if (tab.reselect) {
          tab.reselect();
          return;
        }
      }
      navigator.reset(tab.route);
    },
  ]);
  // The bar's primary action (`NavigationStack(action:)`): the app's own view in the slot `BottomBar(…).action(…)` fills, so the stack's bar and a
  // bar the app draws itself hold the same FAB, folding with the bar alike.
  const given = action();
  if (given) (bar.$own?.action as (content: Node) => void)(given);
  return bar;
}
