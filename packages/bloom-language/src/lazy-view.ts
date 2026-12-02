// `import lazy`'s runtime, a module of its own and kept small: a lazy boundary on an app's boot
// path brings only this (Metro keeps whole modules), not `lazy.ts`'s older `lazy { }` form.
import {
  type ComponentType,
  createElement,
  type LazyExoticComponent,
  lazy,
  type ReactNode,
  Suspense,
  use,
  useState,
} from 'react';
import { toElement } from './render';
import { isViewFactory } from './view';

/** A lazily loaded view's props: a Bloom view's (a `view()`'s factory) or a React component's. */
export type LazyViewProps<V> =
  V extends ComponentType<infer P>
    ? P
    : V extends (...args: infer A) => unknown
      ? NonNullable<A[0]>
      : never;

/** A lazy view: React's lazy component, carrying the loader `preload` starts. */
type Preloadable = { $load?: () => Promise<unknown> };

/**
 * A view whose module loads when it is first drawn (React's `lazy`), or when `preload` starts it:
 * what the language compiler emits for each name of `import lazy { X } from "./X"`, as
 * `lazyView(() => import("./X").then((m) => m.X))`. The load is memoised, so drawing and
 * preloading share one; a failed load is forgotten, so the next one tries again. A Bloom view (a
 * `view()`'s factory) is drawn as a component of its own, made once with the load.
 */
export function lazyView<V>(
  load: () => Promise<V>,
): LazyExoticComponent<ComponentType<LazyViewProps<V>>> {
  let loading: Promise<{ default: ComponentType<LazyViewProps<V>> }> | undefined;
  const loader = () =>
    (loading ??= load().then(
      (value) => {
        if (!isViewFactory(value)) return { default: value as ComponentType<LazyViewProps<V>> };
        const LazyView = (props: LazyViewProps<V>) => toElement(value(props as object));
        LazyView.displayName = value.name || 'View';
        return { default: LazyView };
      },
      (error: unknown) => {
        loading = undefined;
        throw error;
      },
    ));
  return Object.assign(lazy(loader), { $load: loader });
}

/**
 * Starts loading a lazy view's module (`lazyView`), as drawing it would: `preload(X)` of an
 * `import lazy`, on an idle moment or a hover before the view is shown. A failure is left for
 * the draw to meet (and retry).
 */
export function preload(view: object): void {
  (view as Preloadable).$load?.().catch(() => undefined);
}

const settled = () => undefined;

/** Suspends until `promise` has settled. */
function Wait({ promise }: { promise: Promise<unknown> }) {
  use(promise);
  return null;
}

/**
 * `Deferred(after: p) { … } placeholder: { … }`: `Suspense`, its fallback drawn until the
 * content's lazy views have loaded and `after()`'s promise has settled (a rejection too: the
 * content then meets its own errors). `after` is called once per mount, never per render: the
 * promise is held here, outside the boundary, as a component that suspends on its first mount
 * keeps no state.
 */
export function DeferredAfter(props: {
  after: () => unknown;
  fallback: ReactNode;
  children: ReactNode;
}) {
  const [promise] = useState(() => Promise.resolve(props.after()).then(settled, settled));
  return createElement(
    Suspense,
    { fallback: props.fallback },
    props.children,
    createElement(Wait, { promise }),
  );
}
