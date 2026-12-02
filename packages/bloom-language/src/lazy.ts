import type { ComponentType } from 'react';
import { asComponent } from './lazy-view';

export { asComponent };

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
