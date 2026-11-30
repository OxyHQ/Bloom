import { createElement, type ReactElement } from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

import { LIGHT, PaintContext } from './support/bloom-theme';
import { gradientStops, linearGradientImage } from '../gradient';
import { LinearGradient, Text, VStack, ZStack } from '../primitives';
// `.pressScale()` is drawn by the motion family, which the root loads (an app's module imports it).
import '../motion/feature';
import { toElement } from '../render';
import type { InkToken } from '../tokens';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const consoleError = console.error;
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('react-test-renderer is deprecated')) return;
    consoleError(...args);
  });
});

/** A token as itself: what the geometry writes, without a theme. */
const named = (color: InkToken): string => (typeof color === 'string' ? color : color.value);

describe('a linear gradient’s stops', () => {
  it('spaces colours evenly, first at 0 and last at 1, as SwiftUI does', () => {
    expect(gradientStops(['transparent', 'black/30', 'black'])).toEqual([
      { color: 'transparent', location: 0 },
      { color: 'black/30', location: 0.5 },
      { color: 'black', location: 1 },
    ]);
  });

  it('clamps stops to [0, 1] and keeps them in order', () => {
    expect(
      gradientStops([
        { color: 'white', location: -1 },
        { color: 'black', location: 0.6 },
        { color: 'primary', location: 0.4 },
        { color: 'accent', location: 2 },
      ]).map((stop) => stop.location),
    ).toEqual([0, 0.6, 0.6, 1]);
  });
});

describe('a linear gradient’s CSS', () => {
  it('runs top to bottom with each stop at its location', () => {
    expect(
      linearGradientImage(
        {
          gradient: [
            { color: 'transparent', location: 0 },
            { color: 'black/30', location: 0.4 },
            { color: 'black/80', location: 0.7 },
            { color: 'black', location: 1 },
          ],
          startPoint: 'top',
          endPoint: 'bottom',
        },
        named,
      ),
    ).toBe('linear-gradient(to bottom, transparent 0%, black/30 40%, black/80 70%, black 100%)');
  });

  it('places the stops between its two points: center to bottom fades over the lower half', () => {
    expect(
      linearGradientImage(
        { gradient: ['white', 'black'], startPoint: 'center', endPoint: 'bottom' },
        named,
      ),
    ).toBe('linear-gradient(to bottom, white 50%, black 100%)');
    expect(
      linearGradientImage(
        { gradient: ['white', 'black'], startPoint: 'trailing', endPoint: 'leading' },
        named,
      ),
    ).toBe('linear-gradient(to left, white 0%, black 100%)');
  });

  it('runs corner to corner as CSS’s corner gradient', () => {
    expect(
      linearGradientImage(
        { gradient: ['primary', 'accent'], startPoint: 'top-leading', endPoint: 'bottom-trailing' },
        named,
      ),
    ).toBe('linear-gradient(to bottom right, primary 0%, accent 100%)');
  });

  it('takes any other direction as an angle', () => {
    expect(
      linearGradientImage(
        { gradient: ['white', 'black'], startPoint: 'top-leading', endPoint: 'trailing' },
        named,
      ),
    ).toMatch(/^linear-gradient\(116\.5651deg, white [\d.]+%, black [\d.]+%\)$/);
  });

  it('is one colour with one stop, or with its two points the same', () => {
    expect(
      linearGradientImage({ gradient: ['black'], startPoint: 'top', endPoint: 'bottom' }, named),
    ).toBe('linear-gradient(to bottom, black 0%, black 0%)');
    expect(
      linearGradientImage(
        { gradient: ['white', 'black'], startPoint: 'center', endPoint: 'center' },
        named,
      ),
    ).toBe('linear-gradient(white, white)');
  });
});

function mount(element: ReactElement): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(createElement(PaintContext.Provider, { value: LIGHT }, element));
  });
  return renderer;
}

/** A style as one object: an array's entries merged in order. */
function flat(style: unknown): Record<string, unknown> {
  if (Array.isArray(style)) return Object.assign({}, ...style.map(flat));
  return typeof style === 'object' && style !== null ? (style as Record<string, unknown>) : {};
}

function gradientStyle(renderer: ReactTestRenderer): Record<string, unknown> {
  const host = renderer.root.find(
    (instance) =>
      typeof instance.type === 'string' &&
      typeof flat(instance.props.style).experimental_backgroundImage === 'string',
  );
  return flat(host.props.style);
}

describe('LinearGradient drawn', () => {
  it('paints its colours from the theme into React Native’s background image', () => {
    const style = gradientStyle(
      mount(toElement(VStack(LinearGradient(['transparent', 'black/60'], 'top', 'bottom')))),
    );
    expect(style.experimental_backgroundImage).toMatch(
      /^linear-gradient\(to bottom, transparent 0%, (rgba\(0, ?0, ?0, ?0\.6\)|#00000099) 100%\)$/,
    );
  });

  it('takes the space it is given, but for a side its frame sets', () => {
    const greedy = gradientStyle(
      mount(toElement(VStack(LinearGradient(['white', 'black'], 'top', 'bottom')))),
    );
    expect(greedy).toMatchObject({ flexGrow: 1, alignSelf: 'stretch' });
    const framed = gradientStyle(
      mount(
        toElement(
          VStack(LinearGradient(['white', 'black'], 'top', 'bottom').frame({ height: 120 })),
        ),
      ),
    );
    expect(framed.flexGrow).toBeUndefined();
    expect(framed).toMatchObject({ alignSelf: 'stretch', height: 120 });
  });
  it('covers a ZStack its other children size, as Fill does', () => {
    const style = gradientStyle(
      mount(
        toElement(ZStack(Text('reel'), LinearGradient(['transparent', 'black'], 'top', 'bottom'))),
      ),
    );
    expect(style).toMatchObject({ position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 });
    expect(style.flexGrow).toBeUndefined();
  });

  it('keeps its image under a press’s motion', () => {
    const style = gradientStyle(
      mount(
        toElement(
          VStack(
            LinearGradient(['white', 'black'], 'top', 'bottom')
              .frame({ height: 120 })
              .onPress(() => {})
              .pressScale(),
          ),
        ),
      ),
    );
    expect(style.experimental_backgroundImage).toMatch(/^linear-gradient\(to bottom, /);
  });

  it('never writes a colour it cannot resolve: the surface’s fill is the background', () => {
    const style = gradientStyle(
      mount(toElement(VStack(LinearGradient(['transparent', 'surfaceFill'], 'top', 'bottom')))),
    );
    expect(style.experimental_backgroundImage).not.toMatch(/undefined/);
  });
});
