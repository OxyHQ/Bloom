// The React interop host (ADR 0004): a view built for the DOM, mounted inside a React tree, so an
// app moves to the DOM screen by screen. A TEMPORARY bridge for the migration: it goes when the
// app's React shell does.
//
//   <BloomDomHost view={NotificationSettings} props={{ … }} />
//
// The host renders one element and mounts the view into it once; a prop React passes again is a
// write to that prop's signal, so the view updates in place (no remount). The view's nodes are
// not React's: React never reconciles inside the host.
import { createElement, useEffect, useLayoutEffect, useRef } from 'react';
import { mount, type Node } from './core';
import { $signal, type Getter } from './reactive';

type Props = Record<string, unknown>;

const useIsomorphicLayoutEffect = typeof document === 'undefined' ? useEffect : useLayoutEffect;

/**
 * A DOM view (`function View($props) { … }`) in a React tree. `props` are read by the view as its
 * props; each one changing is one signal write.
 */
export function BloomDomHost<P extends Props>(host: {
  readonly view: (props: P) => Node;
  readonly props?: P;
  readonly className?: string;
  readonly style?: Record<string, string | number>;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const signals = useRef<Map<string, readonly [Getter<unknown>, (v: unknown) => void]> | null>(
    null,
  );
  // Each prop through its signal: written on every render, read where the view uses it.
  const props = host.props ?? ({} as P);
  if (signals.current) {
    for (const [key, value] of Object.entries(props)) signals.current.get(key)?.[1](value);
  }
  useIsomorphicLayoutEffect(() => {
    const parent = ref.current;
    if (!parent) return;
    const map = new Map<string, readonly [Getter<unknown>, (v: unknown) => void]>();
    const live = {} as P;
    for (const [key, value] of Object.entries(props)) {
      const s = $signal<unknown>(value);
      map.set(key, s);
      Object.defineProperty(live, key, { enumerable: true, get: s[0] });
    }
    signals.current = map;
    const dispose = mount(host.view, parent, live);
    return () => {
      signals.current = null;
      dispose();
    };
    // Mounted once per view: a prop's change is a signal write above, not a remount.
  }, [host.view]);
  return createElement('div', {
    ref,
    className: host.className,
    style: { display: 'contents', ...host.style },
    'data-bloom-dom': '',
  });
}
