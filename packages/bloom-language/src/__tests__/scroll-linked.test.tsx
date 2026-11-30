/**
 * `.scrollLinked()`: a view's scale, offset and opacity follow the nearest
 * enclosing scroll's offset (Bloom's `useScrollOffset`) through a range, from
 * the identity at its start to the given values at its end, clamped; with no
 * enclosing scroll it stays at the identity. The values are worklets the one
 * mapper reads (Reanimated, on the UI thread): the stand-in here runs them on
 * each render.
 */
import { createElement, type ReactElement } from 'react';
import TestRenderer, {
  act,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';

import { ScrollOffsetProvider } from '@oxy.so/bloom/layout';
import { LIGHT, PaintContext } from './support/bloom-theme';
import { Text, VStack } from '../primitives';
import { toElement } from '../render';
import type { Child, ScrollLinkedSpec } from '../node';
// The motion layer, as `@oxy.so/bloom-language/motion` loads it (the suite draws through render.tsx).
import '../motion/feature';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const all = (renderer: ReactTestRenderer, type: string): ReactTestInstance[] =>
  renderer.root.findAll((instance) => instance.type === type);
// biome-ignore lint/suspicious/noExplicitAny: resolved styles are read loosely in assertions
const flat = (style: unknown): Record<string, any> =>
  Object.assign({}, ...(Array.isArray(style) ? style.flat(4) : [style]).filter(Boolean));

const header = <T extends { scrollLinked(value: ScrollLinkedSpec): T }>(node: T): T =>
  node.scrollLinked({
    over: { lowerBound: 0, upperBound: 100 },
    scale: 0.5,
    y: 20,
    opacity: 'half',
  });

function Scrolled({ offset, node }: { offset: { value: number } | null; node: Child }) {
  const tree: ReactElement = toElement(node);
  return offset === null
    ? tree
    : createElement(ScrollOffsetProvider, { value: offset as never }, tree);
}

function mount(offset: { value: number } | null, node: Child) {
  let r!: ReactTestRenderer;
  act(() => {
    r = TestRenderer.create(
      createElement(
        PaintContext.Provider,
        { value: LIGHT },
        createElement(Scrolled, { offset, node }),
      ),
    );
  });
  return { r };
}

const style = (r: ReactTestRenderer) => flat(all(r, 'Animated.View')[0]?.props.style);

describe('.scrollLinked()', () => {
  it('interpolates from the identity to its values through the range, clamped outside it', () => {
    // The stand-in runs a worklet on each render (Reanimated runs it on the UI thread, with no
    // render): one mount for each offset.
    const at = (value: number) => style(mount({ value }, header(VStack(Text('Ada')))).r);
    // Halfway: half of each change.
    expect(at(50).transform).toEqual([
      { translateX: 0 },
      { translateY: 10 },
      { rotate: '0deg' },
      { scale: 0.75 },
    ]);
    expect(at(50).opacity).toBeCloseTo(0.75);
    expect(at(400).transform).toEqual([
      { translateX: 0 },
      { translateY: 20 },
      { rotate: '0deg' },
      { scale: 0.5 },
    ]);
    expect(at(400).opacity).toBeCloseTo(0.5);
    expect(at(-30).transform).toEqual([
      { translateX: 0 },
      { translateY: 0 },
      { rotate: '0deg' },
      { scale: 1 },
    ]);
    expect(at(-30).opacity).toBeCloseTo(1);
  });

  it('multiplies the chain’s own scale and opacity, and adds to its offset', () => {
    const offset = { value: 100 };
    const { r } = mount(
      offset,
      header(VStack(Text('Ada')).scale('pressed').opacity('half').offset({ y: 'md' })),
    );
    expect(style(r).transform).toEqual([
      { translateX: 0 },
      { translateY: 32 },
      { rotate: '0deg' },
      { scale: 0.49 },
    ]);
    expect(style(r).opacity).toBeCloseTo(0.25);
  });

  it('stays at the identity with no enclosing scroll', () => {
    const { r } = mount(null, header(VStack(Text('Ada'))));
    expect(style(r).transform).toEqual([
      { translateX: 0 },
      { translateY: 0 },
      { rotate: '0deg' },
      { scale: 1 },
    ]);
    expect(style(r).opacity).toBeUndefined();
  });
});
