import type { ComponentType } from 'react';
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
