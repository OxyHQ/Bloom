// `Deferred(after:)`'s runtime, a module of its own: `lazy-view.ts` is on an app's boot path, so
// only a screen that waits on `after:` brings this.
import { createElement, type ReactNode, Suspense, use, useState } from 'react';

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
