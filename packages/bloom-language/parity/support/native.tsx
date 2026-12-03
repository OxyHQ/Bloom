/**
 * Native parity: a language node and the Bloom element it stands for, each
 * mounted under Bloom's real provider, compared as committed host trees.
 *
 * A host is compared on its type, every prop (styles flattened, so an array
 * and the object it merges to are the same paint; handlers by presence), and
 * its children in order. Nothing is allowed to differ. A Pressable's style
 * that is a function of its pressed state is compared as it draws at rest, as
 * React Native's Pressable resolves it (Bloom's mock hands it on unresolved).
 */
import { isValidElement, type ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import TestRenderer, { act, type ReactTestRendererJSON } from 'react-test-renderer';
import { BloomThemeProvider } from '@oxy.so/bloom/theme';
import { PortalOutlet, PortalProvider } from '@oxy.so/bloom/portal';

import { type ParityCase, type Scheme, SCHEMES } from './cases';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

export interface HostTree {
  type: string;
  props: Record<string, unknown>;
  children: (HostTree | string)[];
}

/**
 * React's `useId` counts across roots, and Bloom counts nine SVG ids with a
 * module counter of its own (`bloom-stat-tile3`, `bloom-story-ring-2`: the
 * `IdCounter++` in its source); an id is compared by its order in the tree,
 * not its count.
 */
const REACT_ID = /_r_[0-9a-z]+_|(?<=[-_:«#])r[0-9a-z]+(?=[-_:»)]|$)/g;
const BLOOM_ID =
  /\bbloom-(?:alerts-fade|call-scrim-|call-stage-|heading-cone|media-card-cover-|stat-tile|story-ring-|story-scrim-|theme-toggle-gradient)\d+\b/g;
let ids: Map<string, string> = new Map();

function byOrder(id: string): string {
  let seen = ids.get(id);
  if (seen === undefined) {
    seen = `id${ids.size}`;
    ids.set(id, seen);
  }
  return seen;
}

function value(input: unknown): unknown {
  if (typeof input === 'function') return '[function]';
  // Bloom's counted ids first (their prefixes are Bloom's own), then React's.
  if (typeof input === 'string') return input.replace(BLOOM_ID, byOrder).replace(REACT_ID, byOrder);
  if (Array.isArray(input)) return input.map(value);
  // An element handed to a host as a prop (a scroll view's refresh control) is
  // what it draws: its type and props, not who created it.
  if (isValidElement(input)) {
    const type = input.type as string | { displayName?: string; name?: string } | undefined;
    return {
      element: typeof type === 'object' ? (type.displayName ?? type.name) : type,
      props: value(input.props),
    };
  }
  if (input !== null && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(input).sort()) {
      const entry = (input as Record<string, unknown>)[key];
      if (entry !== undefined) out[key] = value(entry);
    }
    return out;
  }
  return input;
}

function normalize(node: ReactTestRendererJSON | string): HostTree | string {
  if (typeof node === 'string') return node;
  const props: Record<string, unknown> = {};
  for (const key of Object.keys(node.props).sort()) {
    // A ref is how a host is reached, never what it draws.
    if (key === 'ref') continue;
    const prop = node.props[key];
    if (prop === undefined) continue;
    const style =
      key === 'style' && node.type === 'Pressable' && typeof prop === 'function'
        ? prop({ pressed: false })
        : prop;
    props[key] = key === 'style' ? value(StyleSheet.flatten(style) ?? {}) : value(prop);
  }
  if (props.style !== undefined && Object.keys(props.style as object).length === 0)
    delete props.style;
  return {
    type: node.type,
    props,
    children: (node.children ?? []).map(normalize),
  };
}

/** The app root an element is drawn in: Bloom's provider and portal host, in `scheme`. */
export type NativeFrame = (element: ReactNode, scheme: Scheme) => ReactNode;

/** This checkout's Bloom root: its provider, and the portal host an app root mounts on native. */
const bloomFrame: NativeFrame = (element, scheme) => (
  <BloomThemeProvider fonts={false} mode={scheme}>
    <PortalProvider>
      {element}
      <PortalOutlet />
    </PortalProvider>
  </BloomThemeProvider>
);

/**
 * What `element` commits, under Bloom's provider in `scheme`, with the portal
 * host an app root mounts on native: what a modal portals is drawn after the
 * element, as the app's outlet draws it. `frame` is another root (another
 * Bloom's), drawn the same way.
 */
export function nativeTree(
  element: ReactNode,
  scheme: Scheme = 'light',
  frame: NativeFrame = bloomFrame,
): unknown {
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(<>{frame(element, scheme)}</>);
  });
  const json = renderer.toJSON();
  ids = new Map();
  act(() => renderer.unmount());
  const roots = json === null ? [] : Array.isArray(json) ? json : [json];
  return roots.map(normalize);
}

/** Every case, in every scheme: the language tree commits exactly what Bloom's does. */
export function describeNativeParity(title: string, cases: readonly ParityCase[]): void {
  const consoleError = console.error;
  beforeAll(() => {
    jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
      if (String(args[0]).includes('react-test-renderer is deprecated')) return;
      consoleError(...args);
    });
  });
  describe(title, () => {
    for (const scheme of SCHEMES) {
      describe(scheme, () => {
        it.each(cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
          const bloom = nativeTree(c.bloom(), scheme);
          // Two empty trees are equal and prove nothing, unless that is the claim.
          if (c.drawsNothing?.includes('native')) expect(bloom).toEqual([]);
          else expect(bloom).not.toEqual([]);
          expect(nativeTree(c.language(), scheme)).toEqual(bloom);
        });
      });
    }
  });
}
