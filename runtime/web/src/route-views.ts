// The route screens of a web build (`bloom build web`), each in a chunk of its own: the generated `RouteScreen` names each screen,
// layout and tabs view through `$lazyView`, the entry loads the views of the routes the page's address draws before it mounts the app
// (so the first frame is the screen, as when everything was one file), and the rest load once the page is idle, so a later push draws
// its screen at once. A view drawn before its chunk is there (a push in the first idle moment) draws nothing until it arrives, in place.
// `bloom dev web` loads every module by itself and never goes through here.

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

/** The view `name` of the module `load` imports, drawn as itself once it is loaded. */
export function $lazyView<P>(
  name: string,
  load: () => Promise<Record<string, unknown>>,
): (props: P) => Node {
  const lazy: LazyView = { load };
  views.set(name, lazy);
  return (props: P): Node => {
    if (lazy.view) return (lazy.view as (props: P) => Node)(props);
    const [ready, setReady] = $signal(false);
    fetchView(name, lazy).then(() => setReady(true), reloadOnce);
    return $switch(
      () => (ready() ? 1 : 0),
      [() => null, () => (lazy.view as (props: P) => Node)(props)],
    );
  };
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

/** Every other view, once the page is idle (not when the person asked to save data): the next screen is there before it is pushed. */
export function preloadViews(): void {
  const connection = (globalThis.navigator as { connection?: { saveData?: boolean } } | undefined)
    ?.connection;
  if (connection?.saveData) return;
  const idle =
    (globalThis as { requestIdleCallback?: (fn: () => void) => number }).requestIdleCallback ??
    ((fn: () => void) => setTimeout(fn, 200));
  idle(() => void loadViews([...views.keys()]));
}
