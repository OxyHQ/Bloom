// The route screens of a web build (`bloom build web`), each in a chunk of its own: the generated `RouteScreen` names each screen,
// layout and tabs view through `$lazyView`, the entry loads the views of the routes the page's address draws before it mounts the app
// (so the first frame is the screen, as when everything was one file), and the rest load once the page is idle, so a later push draws
// its screen at once. A view drawn before its chunk is there (a push in the first idle moment) draws nothing until it arrives, in place.
// `bloom dev web` loads every module by itself and never goes through here.
//
// The same loader is the language's `import lazy` of a view (`$lazy`): a view whose module loads when it is first drawn or
// `preload(X)`ed, drawn inside `Deferred { X(…) } placeholder: { … }` (`$deferred`), which shows its placeholder until each lazy view it
// draws has loaded: a sheet, a dialog, a settings page leave the page's entry and load when they are opened.

import { $switch, type Node } from './core';
import { routesAtAddress } from './navigator';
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

/** The views of the routes the page's address draws (the stack a link or a reload opens), by case: what the entry waits for before it mounts. */
export function loadRouteViews(
  byCase: Readonly<Record<string, readonly string[]>>,
): Promise<unknown> {
  return loadViews(routesAtAddress().flatMap((kind) => byCase[kind] ?? []));
}

/**
 * Every other view, once the page is idle (not when the person asked to save data): the next screen is there before it is pushed, and
 * then, at the next idle moment, each `import lazy` view not drawn yet, so a sheet or a dialog opens on its content, never its placeholder,
 * while the first load carries neither.
 */
export function preloadViews(): void {
  const connection = (globalThis.navigator as { connection?: { saveData?: boolean } } | undefined)
    ?.connection;
  if (connection?.saveData) return;
  const idle =
    (globalThis as { requestIdleCallback?: (fn: () => void) => number }).requestIdleCallback ??
    ((fn: () => void) => setTimeout(fn, 200));
  idle(
    () =>
      void loadViews([...views.keys()]).then(() =>
        idle(() => {
          for (const [name, lazy] of lazies) if (!lazy.view) fetchView(name, lazy).catch(() => {});
        }),
      ),
  );
}
