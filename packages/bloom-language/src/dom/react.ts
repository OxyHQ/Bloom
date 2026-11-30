// The React interop host (ADR 0004), `@oxy.so/bloom-language/dom/react`: a view built for the DOM,
// mounted inside a React tree, so an app moves to the DOM screen by screen. The DOM runtime's one
// module that imports React (an optional peer of the package). A TEMPORARY bridge for the
// migration: it goes when the app's React shell does.
//
//   <BloomDomHost view={NotificationSettings} props={{ … }} />
//
// - The view is mounted once into one element; a prop React passes again is a write to that
//   prop's signal, so the view updates in place (no remount). React never reconciles inside it.
// - The view's TS hooks (`let user = useAuth()`, compiled to `View.$hooks`) run here, in this
//   component's render, as React requires; what they give is a signal the view reads.
// - Its TS components (`$react`) are drawn by this component through portals into the view's
//   elements, so the app's providers (theme, auth, router) reach them; a Bloom view given to one
//   (a prop, its children) is a `DomSlot`, its nodes mounted into a React element.
// - `$reactView(View)` is the React component a module compiled inside a React app exports
//   (the Metro adapter's per-module renderer): `<View … />` mounts it here, so the module's TS
//   importers do not change.
// - The runtime's stylesheet is adopted by the document once, when the first view mounts.
import { adoptStyleSheet } from '@oxy.so/bloom/styles';
import {
  createElement,
  Fragment,
  type ReactElement,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useSyncExternalStore,
} from 'react';
import { createPortal } from 'react-dom';
import { mount, type Node } from './core';
import { $signal, type Context, type Getter, type ReactHost } from './reactive';
import { STYLESHEET } from './styles.generated';

type Props = Record<string, unknown>;
type HookedView<P> = ((props: P) => Node) & { $hooks?: (props: P) => unknown };

const useIsomorphicLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

/** The runtime's stylesheet's id among the document's adopted sheets. */
const SHEET_ID = 'bloom-dom';

/**
 * The runtime's stylesheet, adopted once per document through Bloom's `adoptStyleSheet`, as Bloom's
 * own web forks adopt theirs: a constructed sheet, which CSP's `style-src 'self'` does not block as
 * it blocks an inline `<style>` (AGENTS.rules.md, Web fork CSS). Its rules are the runtime's own
 * `.bl-*` classes, which no app sheet styles. In a React app Bloom's provider owns the theme: its
 * variables are inline on the root element, so they win over the stylesheet's defaults, and its
 * mode (the root's `dark` class) is the page's `color-scheme`, which picks each baked paint's
 * `light-dark()`.
 */
const SHEET = `${STYLESHEET}:root:not(.dark){color-scheme:light}:root.dark{color-scheme:dark}\n`;

/**
 * A TS component the view draws, through a portal into one of its elements. Its props are a
 * store its `Outlet` reads, so a change of them renders that component alone: never the host,
 * whose render runs the view's hooks again.
 */
interface Portal {
  readonly target: Element;
  readonly component: unknown;
  props: Props;
  readonly listeners: Set<() => void>;
}

/** One portal's component, rendered again when its props change. */
function Outlet({ portal }: { readonly portal: Portal }): ReactElement {
  const props = useSyncExternalStore(
    (listener) => {
      portal.listeners.add(listener);
      return () => portal.listeners.delete(listener);
    },
    () => portal.props,
    () => portal.props,
  );
  return createElement(portal.component as never, props);
}

/** Whether two hook results are the same values, field by field (`dom_hooks_fn` makes a new object each render). */
function sameHooks(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) return false;
  return keys.every(
    (key) =>
      key in b &&
      Object.is((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
  );
}

/** A Bloom view's nodes inside a React element (a view given to a TS component). */
function DomSlot(slot: { readonly make: () => { build: () => Node; context: Context | null } }) {
  const ref = useRef<HTMLSpanElement | null>(null);
  useIsomorphicLayoutEffect(() => {
    if (!ref.current) return;
    const { build, context } = slot.make();
    return mount(build, ref.current, undefined, context ?? undefined);
  }, [slot.make]);
  return createElement('span', { ref, style: { display: 'contents' } });
}

/**
 * A DOM view (`function View(props) { … }`) in a React tree. `props` are read by the view as its
 * props; each one changing is one signal write.
 */
export function BloomDomHost<P extends Props>(host: {
  readonly view: HookedView<P>;
  readonly props?: P;
  readonly className?: string;
  readonly style?: Record<string, string | number>;
}): ReactElement {
  const ref = useRef<HTMLDivElement | null>(null);
  const props = host.props ?? ({} as P);
  // The view's TS hooks, every render, as a component runs its own.
  const hooked = host.view.$hooks?.(props);
  const latest = useRef({ props, hooked });
  latest.current = { props, hooked };
  const signals = useRef<Map<string, readonly [Getter<unknown>, (v: unknown) => void]> | null>(
    null,
  );
  const portals = useRef(new Map<number, Portal>());
  const [, redraw] = useReducer((n: number) => n + 1, 0);

  // Each render's props and hooks, into their signals (after the first mount, which reads them):
  // every prop the view has read, so one given later or no longer given is a write too. The hooks'
  // result is a new object each render: it is written only when one of its values changed, so a
  // render with the same values wakes nothing.
  useIsomorphicLayoutEffect(() => {
    const map = signals.current;
    if (!map) return;
    for (const [key, signal] of map) {
      if (key !== '$hooks') signal[1](latest.current.props[key]);
      else if (!sameHooks(signal[0](), latest.current.hooked)) signal[1](latest.current.hooked);
    }
  });

  useIsomorphicLayoutEffect(() => {
    const parent = ref.current;
    if (!parent) return;
    let next = 0;
    const react: ReactHost = {
      // A portal added or removed renders the host (its list of portals); a portal's new props
      // render its `Outlet` alone.
      portal(target, component, given) {
        const id = next++;
        portals.current.set(id, { target, component, props: given, listeners: new Set() });
        redraw();
        return {
          update(updated) {
            const portal = portals.current.get(id);
            if (!portal) return;
            portal.props = updated;
            for (const listener of portal.listeners) listener();
          },
          remove() {
            portals.current.delete(id);
            redraw();
          },
        };
      },
      slot(make) {
        return createElement(DomSlot, { make: make as never });
      },
      view: (view) => hostedView(view as HookedView<Props>),
    };
    adoptStyleSheet(SHEET_ID, SHEET);
    const map = new Map<string, readonly [Getter<unknown>, (v: unknown) => void]>();
    // A prop's signal is made when the view first reads it, from the latest props, so a prop
    // React gives only later (an optional one) is as live as one given from the start.
    const signal = (key: string) => {
      let s = map.get(key);
      if (!s) {
        s = $signal<unknown>(key === '$hooks' ? latest.current.hooked : latest.current.props[key]);
        map.set(key, s);
      }
      return s;
    };
    const live = new Proxy({} as P, {
      get(_, key) {
        if (typeof key !== 'string') return undefined;
        if (key === '$hooks') return host.view.$hooks ? signal(key)[0] : undefined;
        return signal(key)[0]();
      },
      has: (_, key) => typeof key === 'string' && key in latest.current.props,
      ownKeys: () => Reflect.ownKeys(latest.current.props),
      getOwnPropertyDescriptor: (_, key) =>
        typeof key === 'string' && key in latest.current.props
          ? { enumerable: true, configurable: true, value: signal(key)[0]() }
          : undefined,
    });
    signals.current = map;
    const dispose = mount(host.view, parent, live, { react });
    return () => {
      signals.current = null;
      dispose();
      portals.current.clear();
    };
    // Mounted once per view: a prop's change is a signal write above, not a remount.
  }, [host.view]);

  return createElement(
    Fragment,
    null,
    createElement('div', {
      ref,
      className: host.className,
      style: { display: 'contents', ...host.style },
      'data-bloom-dom': '',
    }),
    ...[...portals.current].map(([id, portal]) =>
      createPortal(createElement(Outlet, { portal }), portal.target, String(id)),
    ),
  );
}

/** Each hooked view's React component, made once, so React keeps its state between draws. */
const hosted = new WeakMap<object, unknown>();
function hostedView<P extends object>(view: HookedView<P>): unknown {
  let component = hosted.get(view);
  if (!component) {
    component = $reactView(view);
    hosted.set(view, component);
  }
  return component;
}

/** The React component `$reactView` makes, with the view's DOM function beside it. */
export type ReactView<P> = ((props: P) => ReactElement) & {
  readonly $dom: HookedView<P>;
  displayName?: string;
};

/**
 * A DOM view as the React component a module compiled inside a React app exports in its place
 * (ADR 0004's migration, the Metro adapter's per-module renderer): `<View title="…" />` mounts it
 * through `BloomDomHost`, each new prop a signal write. `View.$dom` is the view itself, what
 * another DOM module's view calls (`$dom(View)`). Temporary, as the host is.
 */
export function $reactView<P extends object>(view: HookedView<P>): ReactView<P> {
  const host = BloomDomHost as (host: { view: HookedView<P>; props?: P }) => ReactElement;
  const component = ((props: P) => createElement(host, { view, props })) as ReactView<P>;
  Object.defineProperty(component, '$dom', { value: view });
  component.displayName = view.name;
  return component;
}
