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

type Props = Record<string, unknown>;
type HookedView<P> = ((props: P) => Node) & { $hooks?: (props: P) => unknown };

const useIsomorphicLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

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

  // Each render's props and hooks, into their signals (after the first mount, which reads them).
  useIsomorphicLayoutEffect(() => {
    const map = signals.current;
    if (!map) return;
    for (const [key, value] of Object.entries(latest.current.props)) map.get(key)?.[1](value);
    map.get('$hooks')?.[1](latest.current.hooked);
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
    const map = new Map<string, readonly [Getter<unknown>, (v: unknown) => void]>();
    const live = {} as P;
    for (const [key, value] of Object.entries(latest.current.props)) {
      const s = $signal<unknown>(value);
      map.set(key, s);
      Object.defineProperty(live, key, { enumerable: true, get: s[0] });
    }
    if (host.view.$hooks) {
      const s = $signal<unknown>(latest.current.hooked);
      map.set('$hooks', s);
      Object.defineProperty(live, '$hooks', { value: s[0] });
    }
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
