// The route screens of a web build (`bloom build web`), each in a chunk of its own: the generated `RouteScreen` names each screen,
// layout and tabs view through `$lazyView`, and the entry loads the views of the screen the page's address draws before it mounts the
// app (so the first frame is the screen, as when everything was one file). The page asks for that screen's chunks with its entry (the
// build's page names the root route's, the Worker another address's: ADR 0013). Another address's views are asked for before it is
// opened: when a link to it is pointed at, pressed or focused, and, once the page has loaded and its first screen has settled (its pictures and data in),
// those of the tab bar, of the stack under the screen and of the links on the page; never while the first screen is still loading, so
// on a slow link no chunk takes the bandwidth of the screen's pictures. Each is asked for with every chunk it imports
// (`route-chunks.<hash>.json`), so none waits for the file that imports it. A view drawn before its chunk is there draws nothing until it
// arrives, in place; a change of screen waits for them instead (`viewsLoading`), so a screen opened is drawn whole from its first frame. `bloom dev web` loads every module by itself and never goes through here.
//
// The same loader is the language's `import lazy` of a view (`$lazy`): a view whose module loads when it is first drawn or
// `preload(X)`ed, drawn inside `Deferred { X(…) } placeholder: { … }` (`$deferred`), which shows its placeholder until each lazy view it
// draws has loaded: a sheet, a dialog, a settings page leave the page's entry and load when they are opened, or once the page has loaded.

import { appAddress } from './app-address';
import { $switch, type Node } from './core';
import { routeKindOfHref, routesAtAddress, setRouteViewsLoading, tabRouteKinds } from './navigator';
import { $signal } from './reactive';

type View = (props: never) => Node;

interface LazyView {
  readonly load: () => Promise<Record<string, unknown>>;
  view?: View;
  loading?: Promise<void>;
}

const views = new Map<string, LazyView>();

/** The views of `import lazy` (a sheet's, a dialog's, a settings page's): loaded when drawn, else once the route screens have, at idle. */
const lazies = new Set<readonly [string, LazyView]>();

/** The loads a `Deferred` waits for: each lazy view drawn while its content is built, not loaded yet, adds its own. */
let collecting: Promise<unknown>[] | null = null;

/** The address a failed chunk reloaded once (a build replaced under an open page): a second failure there is reported, never a loop. */
const RELOADED = 'bloom.route-views.reloaded';

function fetchView(name: string, lazy: LazyView): Promise<void> {
  lazy.loading ??= lazy.load().then(
    (module) => {
      lazy.view = module[name] as View;
      try {
        globalThis.sessionStorage?.removeItem(RELOADED);
      } catch {}
    },
    (error: unknown) => {
      lazy.loading = undefined;
      throw error;
    },
  );
  return lazy.loading;
}

/** A chunk that does not load is a build the server no longer has: the page is loaded again, once per address. */
function reloadOnce(error: unknown): void {
  try {
    const here = globalThis.location?.href;
    if (here && globalThis.sessionStorage?.getItem(RELOADED) !== here) {
      globalThis.sessionStorage.setItem(RELOADED, here);
      globalThis.location.reload();
      return;
    }
  } catch {}
  console.error(error);
}

/** A lazy view: drawn as itself once its module has loaded; `preload` starts the load. */
export type LazyComponent<P> = ((props: P) => Node) & { readonly preload: () => Promise<void> };

function lazyComponent<P>(name: string, lazy: LazyView): LazyComponent<P> {
  const draw = (props: P): Node => {
    if (lazy.view) return (lazy.view as (props: P) => Node)(props);
    const [ready, setReady] = $signal(false);
    const loading = fetchView(name, lazy);
    collecting?.push(loading.catch(() => {}));
    loading.then(() => setReady(true), reloadOnce);
    return $switch(
      () => (ready() ? 1 : 0),
      [() => null, () => (lazy.view as (props: P) => Node)(props)],
    );
  };
  return Object.assign(draw, { preload: () => fetchView(name, lazy) });
}

/** A route's view `name` of the module `load` imports (`bloom build web`'s routes), kept by name for the entry to load. */
export function $lazyView<P>(
  name: string,
  load: () => Promise<Record<string, unknown>>,
): LazyComponent<P> {
  const lazy: LazyView = { load };
  views.set(name, lazy);
  return lazyComponent(name, lazy);
}

/** `import lazy` of a view: the view `name` of the module `load` imports, loaded when it is first drawn or preloaded. */
export function $lazy<P>(
  name: string,
  load: () => Promise<Record<string, unknown>>,
): LazyComponent<P> {
  const lazy: LazyView = { load };
  lazies.add([name, lazy]);
  return lazyComponent(name, lazy);
}

/** `preload(X)`: starts loading a lazy view's module (a press about to open its sheet). */
export function $preload(view: { preload?: () => Promise<void> }): void {
  void view.preload?.().catch(() => {});
}

/**
 * `Deferred { X(…) } placeholder: { … }`: the content, built at once, shown once each lazy view it draws has loaded, and the placeholder
 * until then (nothing without one). Content whose lazy views are all loaded is shown as it is, in the same frame.
 */
export function $deferred(content: () => Node, placeholder?: () => Node): Node {
  const outer = collecting;
  const pending: Promise<unknown>[] = [];
  collecting = pending;
  let built: Node;
  try {
    built = content();
  } finally {
    collecting = outer;
  }
  if (pending.length === 0) return built;
  const [ready, setReady] = $signal(false);
  const loaded = Promise.all(pending);
  void loaded.then(() => setReady(true));
  const node = $switch(() => (ready() ? 1 : 0), [() => placeholder?.() ?? null, () => built]);
  if (node !== null && typeof node === 'object') waiting.set(node, loaded);
  return node;
}

/** Each `Deferred` still waiting for its lazy views, and what it waits for. */
const waiting = new WeakMap<object, Promise<unknown>>();

/**
 * What a `Deferred` drawn as `node` still waits for (its lazy views' loads), or nothing for any other node. A host that reads what its content
 * is when it builds it (a sheet's `BottomSheet`, which gives the sheet its detents and its toolbar) builds it again once this is done: drawn
 * again, the Deferred is its content itself.
 */
export function deferredLoad(node: unknown): Promise<unknown> | undefined {
  return node !== null && typeof node === 'object' ? waiting.get(node) : undefined;
}

/** Loads `names` (the views a route draws); never fails: a view that did not load tries again where it is drawn. */
export function loadViews(names: readonly string[]): Promise<unknown> {
  const pending: Promise<void>[] = [];
  for (const name of new Set(names)) {
    const lazy = views.get(name);
    if (lazy && !lazy.view) pending.push(fetchView(name, lazy).catch(() => {}));
  }
  return Promise.all(pending);
}

/** Each case's views (the entry's table): what an address is asked for by before it is opened. */
let byCase: Readonly<Record<string, readonly string[]>> = {};

/**
 * The views of the screen the page's address draws (the screen in front of the stack a link or a reload opens: the stack builds the
 * screen under it only when Back uncovers it), by case: what the entry waits for before it mounts.
 */
export function loadRouteViews(
  table: Readonly<Record<string, readonly string[]>>,
): Promise<unknown> {
  byCase = table;
  setRouteViewsLoading(viewsLoading);
  return loadViews(
    routesAtAddress()
      .slice(-1)
      .flatMap((kind) => byCase[kind] ?? []),
  );
}

/**
 * What the route `kind`'s screen still waits for: the load of its views (asked for now, each chunk named at once), or none when they are all
 * here. The stack opens the screen once they are (`navigator.ts`), so a screen opened before its code came is never drawn empty and filled
 * in a moment later, its toolbars and content jumping in: the first time each screen was opened after a load (mention.org, 2026-12-14).
 */
function viewsLoading(kind: string): Promise<unknown> | undefined {
  const names = byCase[kind];
  if (!names?.some((name) => views.get(name)?.view === undefined && views.has(name)))
    return undefined;
  prefetchRoute(kind);
  return loadViews(names);
}

/** The cases whose views have been asked for, and the chunks named in the page's head so far. */
const prefetched = new Set<string>();
const named = new Set<string>();
let chunkTable: Promise<Readonly<Record<string, readonly string[]>>> | undefined;

/** Each route's chunks (`<meta name="bloom-route-chunks">`, the build's hashed file), read once; none without it (`bloom dev web`). */
function routeChunks(): Promise<Readonly<Record<string, readonly string[]>>> {
  chunkTable ??= (async () => {
    const doc = globalThis.document;
    const url = doc?.querySelector('meta[name="bloom-route-chunks"]')?.getAttribute('content');
    if (!doc || !url) return {};
    const answer = await fetch(new URL(appAddress(url), doc.baseURI));
    return answer.ok ? ((await answer.json()) as Record<string, readonly string[]>) : {};
  })().catch(() => ({}));
  return chunkTable;
}

/** The views of the route `kind` asked for, with every chunk they import named at once (`<link rel="modulepreload">`). */
export function prefetchRoute(kind: string): void {
  const names = byCase[kind];
  if (!names || prefetched.has(kind)) return;
  prefetched.add(kind);
  void loadViews(names);
  void routeChunks().then((table) => {
    const doc = globalThis.document;
    for (const chunk of table[kind] ?? []) {
      const href = new URL(appAddress(chunk), doc.baseURI).href;
      if (named.has(href)) continue;
      named.add(href);
      // Its strings too (the standard library's `loadStrings`), which the chunk waits for before it runs.
      const stem = /chunk-([a-z0-9]+)\.js$/.exec(chunk)?.[1];
      if (stem) void strings()?.(stem);
      const link = doc.createElement('link');
      link.rel = 'modulepreload';
      link.href = href;
      doc.head.appendChild(link);
    }
  });
}

/** The standard library's `loadStrings` of a web build (a chunk's own strings), when the page has one. */
const strings = () =>
  (globalThis as { __bloomStrings?: (chunk: string) => Promise<void> }).__bloomStrings;

/** A link pointed at, pressed (a press's start: `pointerdown`, `touchstart`) or focused: the route it opens is asked for before the press ends. */
function onIntent(event: Event): void {
  const link = (event.target as Element | null)?.closest?.('a[href]');
  const href = link?.getAttribute('href');
  const kind = href ? routeKindOfHref(href) : undefined;
  if (kind) prefetchRoute(kind);
}

const idle = (fn: () => void): void => {
  const request = (globalThis as { requestIdleCallback?: (fn: () => void) => number })
    .requestIdleCallback;
  if (request) request(fn);
  else setTimeout(fn, 200);
};

/** Whether a picture in the window is still loading: the first screen's largest paint, most often. */
function picturesLoading(): boolean {
  const doc = globalThis.document;
  const height = globalThis.innerHeight ?? 0;
  for (const picture of Array.from(doc?.images ?? [])) {
    if (picture.complete) continue;
    const box = picture.getBoundingClientRect();
    if (box.width > 0 && box.bottom > 0 && box.top < height) return true;
  }
  return false;
}

/** The longest the page waits for its first screen to settle before it asks for other screens. */
const QUIET_LIMIT_MS = 15000;
/** How long no file may have come in (a chunk, a picture, an answer of the app's API) for the page to be settled. */
const QUIET_MS = 1000;

/** When the last of the page's files came in: every resource the page loads, as the browser reports it. */
let lastResource = 0;
let watching = false;
function watchResources(): void {
  if (watching) return;
  watching = true;
  lastResource = globalThis.performance?.now() ?? 0;
  const Observer = (globalThis as { PerformanceObserver?: typeof PerformanceObserver })
    .PerformanceObserver;
  // Without resource timing, the pictures in the window are what is waited for.
  if (!Observer) return;
  try {
    new Observer((list) => {
      for (const entry of list.getEntries())
        lastResource = Math.max(lastResource, entry.startTime + entry.duration);
    }).observe({ type: 'resource' });
  } catch {}
}

/**
 * `then` once the page has loaded and its first screen has settled: the pictures in the window have come and no file has come in for
 * [`QUIET_MS`] (the screen's data, often several answers one after another), or [`QUIET_LIMIT_MS`] went by; at an idle moment.
 */
export function afterFirstScreen(then: () => void): void {
  const doc = globalThis.document;
  watchResources();
  const started = globalThis.performance?.now() ?? 0;
  const wait = () => {
    const now = globalThis.performance?.now() ?? started;
    const busy = picturesLoading() || now - lastResource < QUIET_MS;
    if (busy && now - started < QUIET_LIMIT_MS) return void setTimeout(wait, 250);
    idle(then);
  };
  if (!doc || doc.readyState === 'complete') wait();
  else globalThis.addEventListener('load', wait, { once: true });
}

/** The routes the page's links open (`<a href>`), each asked for once. */
function linkedRoutes(): void {
  for (const link of Array.from(globalThis.document?.querySelectorAll('a[href]') ?? [])) {
    const kind = routeKindOfHref(link.getAttribute('href') ?? '');
    if (kind) prefetchRoute(kind);
  }
}

let scanning = false;
/** The page's links read again at the next idle moment (a press may have drawn another screen). */
function rescan(): void {
  if (scanning) return;
  scanning = true;
  setTimeout(
    () =>
      idle(() => {
        scanning = false;
        linkedRoutes();
      }),
    500,
  );
}

let preloading = false;

/**
 * Other addresses' views, asked for before they are opened: at once, those of a link pointed at, pressed or focused; once the page has
 * loaded and its first screen has settled (its pictures and its data in; never while the first screen is loading: on a slow link the ~200 chunks of every
 * other screen took the bandwidth of its pictures and held its largest paint 10 s, mention.org on a throttled 4G, 2026-12-11), those of
 * the tab bar, of the stack under the screen (Back) and of the page's links (again after each press), and then each `import lazy` view
 * not drawn yet, so a sheet or a dialog opens on its content, never its placeholder. A reader who asked to save data gets only the first.
 */
export function preloadViews(): void {
  if (preloading) return;
  preloading = true;
  const doc = globalThis.document;
  if (!doc) return;
  for (const type of ['pointerover', 'pointerdown', 'touchstart', 'focusin'])
    doc.addEventListener(type, onIntent, { capture: true, passive: true });
  const connection = (globalThis.navigator as { connection?: { saveData?: boolean } } | undefined)
    ?.connection;
  if (connection?.saveData) return;
  afterFirstScreen(() => {
    for (const kind of [...routesAtAddress(), ...tabRouteKinds()]) prefetchRoute(kind);
    linkedRoutes();
    doc.addEventListener('click', rescan, { capture: true, passive: true });
    idle(() => {
      for (const [name, lazy] of lazies) if (!lazy.view) fetchView(name, lazy).catch(() => {});
    });
  });
}
