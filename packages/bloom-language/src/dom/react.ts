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
// - The runtime's stylesheet goes into the document once, when the first view mounts.
import {
  createElement,
  Fragment,
  type ReactElement,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
} from 'react';
import { createPortal } from 'react-dom';
import { mount, type Node } from './core';
import { $signal, type Context, type Getter, type ReactHost } from './reactive';
import { STYLESHEET } from './styles.generated';

type Props = Record<string, unknown>;
type HookedView<P> = ((props: P) => Node) & { $hooks?: (props: P) => unknown };

const useIsomorphicLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

/** The element that holds the runtime's stylesheet in a React app's document. */
const STYLE_ID = 'bloom-dom-styles';

/**
 * The runtime's stylesheet, once per document, before the app's own sheets so a rule of the app's
 * still wins. In a React app Bloom's provider owns the theme: its variables are inline on the root
 * element, so they win over the stylesheet's defaults, and its mode (the root's `dark` class) is
 * the page's `color-scheme`, which picks each baked paint's `light-dark()`.
 */
function injectStylesheet(document: Document): void {
  if (document.getElementById(STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = STYLE_ID;
  style.textContent = `${STYLESHEET}:root:not(.dark){color-scheme:light}:root.dark{color-scheme:dark}\n`;
  document.head.insertBefore(style, document.head.firstChild);
}

interface Portal {
  readonly target: Element;
  readonly component: unknown;
  props: Props;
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
  // every prop the view has read, so one given later or no longer given is a write too.
  useIsomorphicLayoutEffect(() => {
    const map = signals.current;
    if (!map) return;
    for (const [key, signal] of map) {
      signal[1](key === '$hooks' ? latest.current.hooked : latest.current.props[key]);
    }
  });

  useIsomorphicLayoutEffect(() => {
    const parent = ref.current;
    if (!parent) return;
    let next = 0;
    const react: ReactHost = {
      portal(target, component, given) {
        const id = next++;
        portals.current.set(id, { target, component, props: given });
        redraw();
        return {
          update(updated) {
            const portal = portals.current.get(id);
            if (!portal) return;
            portal.props = updated;
            redraw();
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
    };
    injectStylesheet(parent.ownerDocument);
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
      createPortal(
        createElement(portal.component as never, portal.props),
        portal.target,
        String(id),
      ),
    ),
  );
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
