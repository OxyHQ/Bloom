import { type ComponentType, type LazyExoticComponent, lazy } from 'react';
import { toElement } from './render';
import { isViewFactory } from './view';

/** Each Bloom view's component, made once: React keeps a component's identity across renders. */
const COMPONENTS = new WeakMap<object, ComponentType<object>>();

/**
 * `value` as a React component: a Bloom view (a `view()`'s factory, which builds a node) drawn as
 * an element, any other value as it is.
 */
export function asComponent<T>(value: T): T | ComponentType<object> {
  if (!isViewFactory(value)) return value;
  let component = COMPONENTS.get(value);
  if (component === undefined) {
    const factory = value;
    const LazyView = (props: object) => toElement(factory(props));
    LazyView.displayName = factory.name || 'View';
    component = LazyView;
    COMPONENTS.set(value, component);
  }
  return component;
}

/**
 * A React `lazy` loader whose module's `default` may be a Bloom view: what the language compiler
 * wraps `lazy { import("./X").then { m in ({ default: m.X }) } }`'s loader in, so React gets a
 * component once the module loads.
 */
export function lazyLoader<M extends { default: unknown }>(
  load: () => Promise<M>,
): () => Promise<{ default: ComponentType<any> }> {
  return () =>
    load().then((module) => ({
      ...module,
      default: asComponent(module.default) as ComponentType<any>,
    }));
}

/** A lazily loaded view's props: a Bloom view's (a `view()`'s factory) or a React component's. */
export type LazyViewProps<V> =
  V extends ComponentType<infer P>
    ? P
    : V extends (...args: infer A) => unknown
      ? NonNullable<A[0]>
      : never;

/** Each lazy view's loader, which `preload` starts. */
const LOADERS = new WeakMap<object, () => Promise<unknown>>();

/**
 * A view whose module loads when it is first drawn (React's `lazy`), or when `preload` starts it:
 * what the language compiler emits for each name of `import lazy { X } from "./X"`, as
 * `lazyView(() => import("./X").then((m) => m.X))`. The load is memoised, so drawing and
 * preloading share one; a failed load is forgotten, so the next one tries again. The module's
 * value may be a Bloom view, drawn as a component (`asComponent`).
 */
export function lazyView<V>(
  load: () => Promise<V>,
): LazyExoticComponent<ComponentType<LazyViewProps<V>>> {
  let loading: Promise<{ default: ComponentType<LazyViewProps<V>> }> | undefined;
  const loader = () => {
    loading ??= load().then(
      (value) => ({ default: asComponent(value) as ComponentType<LazyViewProps<V>> }),
      (error: unknown) => {
        loading = undefined;
        throw error;
      },
    );
    return loading;
  };
  const component = lazy(loader);
  LOADERS.set(component, loader);
  return component;
}

/**
 * Starts loading a lazy view's module (`lazyView`), as drawing it would: `preload(X)` of an
 * `import lazy`, on an idle moment or a hover before the view is shown. A failure is left for
 * the draw to meet (and retry).
 */
export function preload(view: object): void {
  LOADERS.get(view)?.().catch(() => undefined);
}
