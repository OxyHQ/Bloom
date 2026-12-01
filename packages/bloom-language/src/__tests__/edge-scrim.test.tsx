import { createElement, type ReactElement } from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';

import { LIGHT, PaintContext } from './support/bloom-theme';
import { EdgeScrim } from '../controls/edge-scrim';
import { VStack } from '../primitives';
import { toElement } from '../render';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const consoleError = console.error;
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('react-test-renderer is deprecated')) return;
    consoleError(...args);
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

/** Bloom's scrim (the stand-in `EdgeScrim`) and the box around it. */
function scrim(renderer: ReactTestRenderer) {
  const drawn = renderer.root.find((instance) => (instance.type as unknown) === 'EdgeScrim');
  const box = drawn.parent;
  return {
    props: drawn.props,
    box: flat(box?.props.style),
    pointerEvents: box?.props.pointerEvents,
  };
}

describe('EdgeScrim drawn', () => {
  it('is Bloom’s EdgeScrim at its edge, fading from the surface it is drawn on', () => {
    const { props } = scrim(mount(toElement(VStack(EdgeScrim('bottom').frame({ height: 96 })))));
    expect(props).toMatchObject({ edge: 'bottom', color: LIGHT.background });
  });

  it('fades from the colour .color names', () => {
    const { props } = scrim(
      mount(toElement(VStack(EdgeScrim('top').color('primary').frame({ height: 96 })))),
    );
    expect(props).toMatchObject({ edge: 'top', color: LIGHT.primary });
  });

  it('spans its stack at its frame’s height and takes no presses', () => {
    const { box, pointerEvents } = scrim(
      mount(toElement(VStack(EdgeScrim('bottom').frame({ height: 96 })))),
    );
    expect(box).toMatchObject({ alignSelf: 'stretch', height: 96 });
    expect(pointerEvents).toBe('none');
  });
});
