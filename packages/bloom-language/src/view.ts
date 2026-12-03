import {
  forwardRef,
  memo,
  type ComponentType,
  type ForwardRefRenderFunction,
  type ReactNode,
  type Ref,
} from 'react';

import { Node, type Child, type ComposedView } from './node';
import { drawRead } from './render';
import { rising, risingOf } from './rising-chrome';

/** The functions `view()` and `inlineView()` made: a Bloom view's export (`isViewFactory`). */
const FACTORIES = new WeakSet<object>();

const NO_CHILDREN: readonly Child[] = [];
const NO_PROPS = Object.freeze({});

/**
 * Makes a component from a body function that takes one props object, as a
 * React component does.
 *
 * ```ts
 * const Badge = view(function Badge(props: { label: string }) {
 *   return Text(props.label).font('caption-1').foreground('muted');
 * });
 * HStack(Badge({ label: 'New' }), ...)
 * ```
 *
 * Calling the result returns a node; the body runs later, when React renders
 * that node, as a React function component of its own, so hooks work in the
 * body. The component is React's `memo` of its host, compared the way React
 * compares props (key by key, `Object.is` each), so it is ONE fiber, and the
 * body re-runs only when a prop changes, or what its tree reads: the body is a
 * tree of its own, which reads the theme once for every node it paints, as a
 * JSX component that reads it does, and none when nothing in it paints from
 * the theme. The environment (the text traits set above the view, the values
 * `.environment()` and `.disabled()` set, and the `.animation()` in scope)
 * arrives through one context, read when something in the tree takes from it,
 * which changes only where an environment modifier or a scope changes it.
 *
 * A body may return a function that builds its tree instead of the tree:
 * what the language compiler lowers a returned chain to, so a press handler
 * that reads a ref, or a ref given to `.ref()`, does not cost the body its
 * React Compiler memoization (a returned function is not called during the
 * body's render, as an argument of a chain's call might be).
 *
 * **React Compiler.** Expo runs the React Compiler in `infer` mode, which
 * finds components by JSX or hook calls; a body that returns chains has
 * neither, so naming it is not enough. The language compiler marks every
 * body passed to `view()` with `"use memo"`, which opts it in. Without the
 * language compiler, write the directive yourself.
 */
export function view<P extends object = Record<string, never>>(
  body: (props: P) => Child | (() => Child),
  /**
   * Whether two props are equal for this view (`memo`'s comparator): `true`
   * skips the render. Without it, `memo` compares each prop with `Object.is`.
   */
  equal?: (previous: Readonly<P>, next: Readonly<P>) => boolean,
): (...props: Record<string, never> extends P ? [props?: P] : [props: P]) => ComposedView {
  // A factory of components is what `view()` is: called once per view, at
  // module scope, never inside a render.
  // biome-ignore lint/correctness/noComponentHookFactories: view() defines one component per call by design
  function ViewHost(props: P): ReactNode {
    const built = body(props);
    const tree = typeof built === 'function' ? built() : built;
    // The screen chrome its body declares rises to the screen drawing it (`rising-chrome.ts`),
    // through a wrapper only when there is some: a body without chrome costs no hook (the
    // cost gate's `view()` body, Mention's dots and frames).
    const values = risingOf(tree);
    const drawn = drawRead(tree);
    return values === undefined ? drawn : rising(values, drawn);
  }
  ViewHost.displayName = body.name || 'View';
  const component = memo(ViewHost, equal) as unknown as ComponentType<object>;
  const read = body as (props: object) => Child | (() => Child);
  const factory: (
    ...props: Record<string, never> extends P ? [props?: P] : [props: P]
  ) => ComposedView = (...args) =>
    new Node('view', { component, props: args[0] ?? NO_PROPS, body: read }, NO_CHILDREN);
  FACTORIES.add(factory);
  return factory;
}

/**
 * A view with a handle: what the language compiler emits for a view with `public func`s, which a
 * parent calls through a `ViewRef` of it (`field?.focus()`). Its body takes the ref a caller's
 * `.ref(r)` passes as its second argument and fills it (`useImperativeHandle`); otherwise it is
 * `view()`'s, one fiber, memoised the same way.
 *
 * ```ts
 * const Field = handleView(function Field(props: { label: string }, ref: Ref<{ focus(): void }>) {
 *   useImperativeHandle(ref, () => ({ focus }), [focus]);
 *   return TextField(...);
 * });
 * Field({ label: 'Name' }).ref(fieldRef)
 * ```
 */
export function handleView<H, P extends object = Record<string, never>>(
  body: (props: P, ref: Ref<H>) => Child | (() => Child),
  equal?: (previous: Readonly<P>, next: Readonly<P>) => boolean,
): (...props: Record<string, never> extends P ? [props?: P] : [props: P]) => ComposedView {
  // biome-ignore lint/correctness/noComponentHookFactories: handleView() defines one component per call by design
  function ViewHost(props: P, ref: Ref<H>): ReactNode {
    const built = body(props, ref);
    const tree = typeof built === 'function' ? built() : built;
    const values = risingOf(tree);
    const drawn = drawRead(tree);
    return values === undefined ? drawn : rising(values, drawn);
  }
  ViewHost.displayName = body.name || 'View';
  // `forwardRef` reads the props without `ref` and memo compares them: the body's own types.
  const render = ViewHost as unknown as ForwardRefRenderFunction<H, object>;
  const component = memo(
    forwardRef(render),
    equal as ((previous: object, next: object) => boolean) | undefined,
  ) as unknown as ComponentType<object>;
  // The screen host reads a body without a ref (`throughViews`): `useImperativeHandle` of
  // `undefined` fills nothing.
  const read = ((props: object) => body(props as P, null)) as (
    props: object,
  ) => Child | (() => Child);
  const factory: (
    ...props: Record<string, never> extends P ? [props?: P] : [props: P]
  ) => ComposedView = (...args) =>
    new Node(
      'view',
      { component, props: args[0] ?? NO_PROPS, body: read, handle: true },
      NO_CHILDREN,
    );
  FACTORIES.add(factory);
  return factory;
}

/** Whether `value` is a Bloom view (what `view()` or `inlineView()` made). */
export function isViewFactory(value: unknown): value is (props?: object) => ComposedView {
  return typeof value === 'function' && FACTORIES.has(value);
}

/**
 * A view with no component of its own: what the language compiler emits for
 * a stateless view whose body is one node (no state, hooks, effects or
 * comparator). Calling it builds the body there, in the caller's render, and
 * the view is drawn where it is placed, in its caller's tree, so it costs no
 * fiber and no hook slot. Modifiers chained on it apply around its body, as
 * they do around a `view()`'s, and its `.id()` is its key.
 *
 * The body must call no hook: it runs wherever the view is called.
 */
export function inlineView<P extends object = Record<string, never>>(
  body: (props: P) => Child,
): (...props: Record<string, never> extends P ? [props?: P] : [props: P]) => ComposedView {
  const factory: (
    ...props: Record<string, never> extends P ? [props?: P] : [props: P]
  ) => ComposedView = (...args) =>
    new Node('view', { body: body((args[0] ?? NO_PROPS) as P) }, NO_CHILDREN);
  FACTORIES.add(factory);
  return factory;
}
