import { createElement, type ReactElement } from 'react';
import TestRenderer, {
  act,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';

import { LIGHT, PaintContext } from './support/bloom-theme';
import { HStack, Text, VStack } from '../primitives';
import { toElement } from '../render';
import { view } from '../view';
import { asymmetric, move, opacity } from '../motion/transition';
import { defineKeyframes } from '../motion/keyframes';
import { regular } from '../glass';
import type { Child } from '../node';
import { transitionNamespace } from '../motion/namespace';
import { useMappedValue, useMotionValue } from '../motion/values';
import { getMotionValue, setMotionValue, type MotionValue } from './support/bloom-motion.web';
// The motion layer, as `@oxy.so/bloom-language/motion` loads it (the suite draws through render.tsx).
import '../motion/feature';

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  Platform: { OS: 'web', select: <T,>(spec: { web?: T; default?: T }) => spec.web ?? spec.default },
}));
jest.mock('@oxy.so/bloom/motion', () => jest.requireActual('./support/bloom-motion.web'));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const consoleError = console.error;
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('react-test-renderer is deprecated')) return;
    consoleError(...args);
  });
});

/** A DOM element as far as the Web Animations API goes: every `animate()` call is recorded. */
interface FakeAnimation {
  target: string;
  frames: unknown;
  options: Record<string, unknown>;
  onfinish: (() => void) | null;
  cancel: () => void;
}
const played: FakeAnimation[] = [];
function element(name: string, children: unknown[] = [], glass?: unknown) {
  return {
    children,
    querySelector: (selector: string) => (selector === '.bloom-surface' ? (glass ?? null) : null),
    animate(frames: unknown, options: Record<string, unknown>) {
      const target = options.pseudoElement ? `${name}${String(options.pseudoElement)}` : name;
      const animation: FakeAnimation = {
        target,
        frames,
        options,
        onfinish: null,
        cancel: () => {},
      };
      played.push(animation);
      return animation;
    },
  };
}
const content = element('content');
const surface = element('surface', [content]);
/** Hosts by testID; the box a glass Surface moves in has none, and holds the Surface. */
function createNodeMock(node: ReactElement) {
  const { testID } = node.props as { testID?: string };
  return element(testID ?? 'box', [], testID === undefined ? surface : undefined);
}

function mount(node: Child): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      createElement(PaintContext.Provider, { value: LIGHT }, toElement(node)),
      { createNodeMock },
    );
  });
  return renderer;
}
function update(renderer: ReactTestRenderer, node: Child): void {
  act(() =>
    renderer.update(createElement(PaintContext.Provider, { value: LIGHT }, toElement(node))),
  );
}
const all = (renderer: ReactTestRenderer, type: string): ReactTestInstance[] =>
  renderer.root.findAll((instance) => instance.type === type);
const flat = (style: unknown): Record<string, unknown> =>
  Object.assign({}, ...(Array.isArray(style) ? style.flat(4) : [style]).filter(Boolean));

beforeEach(() => {
  played.length = 0;
});
const QUART = 'cubic-bezier(0.165,0.84,0.44,1)';

describe('on the web, motion is CSS and the Web Animations API', () => {
  const rise = asymmetric(
    move('top', 'xl').combined(opacity).animation('enter'),
    opacity.animation('exit'),
  );

  it('a transition’s insertion is element.animate() before the first paint, with no Reanimated host', () => {
    mount(VStack([Text('a').testID('a').transition(rise).id('a')]));
    expect(played).toEqual([
      expect.objectContaining({
        target: 'a',
        frames: [
          { offset: 0, easing: QUART, opacity: 0, transform: 'translateY(-20px)' },
          { offset: 1, easing: QUART, opacity: 1, transform: 'translateY(0px)' },
        ],
        options: { duration: 300, fill: 'none' },
      }),
    ]);
  });

  it('the removal holds its last frame, and the list drops the child when it finishes', () => {
    const list = (ids: string[]) =>
      VStack(ids.map((id) => Text(id).testID(id).transition(rise).id(id)));
    const r = mount(list(['a', 'b']));
    played.length = 0;
    update(r, list(['b']));
    const removal = played.find((animation) => animation.target === 'a');
    expect(removal?.options).toEqual({ duration: 180, fill: 'forwards' });
    expect(removal?.frames).toEqual([
      { offset: 0, easing: 'cubic-bezier(0,0,1,1)', opacity: 1 },
      { offset: 1, easing: 'cubic-bezier(0,0,1,1)', opacity: 0 },
    ]);
    expect(all(r, 'Text')).toHaveLength(2);
    act(() => removal?.onfinish?.());
    expect(all(r, 'Text').map((text) => text.props.children)).toEqual(['b']);
  });

  it('a moving view inside a leaving child does not let it go: the leaver’s removal does', () => {
    const list = (ids: string[]) =>
      VStack(
        ids.map((id) =>
          HStack(Text(id).testID(`${id}-label`).scale('pressed'))
            .testID(id)
            .transition(rise)
            .id(id),
        ),
      );
    const r = mount(list(['a', 'b']));
    played.length = 0;
    update(r, list(['b']));
    expect(all(r, 'Text').map((text) => text.props.children)).toEqual(['a', 'b']);
    act(() => played.find((animation) => animation.target === 'a')?.onfinish?.());
    expect(all(r, 'Text').map((text) => text.props.children)).toEqual(['b']);
  });

  it('a glass view’s keyframes tell the engine to route their fade through the material', () => {
    // Bloom's engine does the routing (its own suite, motion-engine.web.test.ts);
    // here: the language hands the glass view's box to it, flagged.
    mount(VStack([VStack(Text('t')).glass(regular).transition(rise).id('t')]));
    expect(played[0]?.target).toBe('box');
  });

  it('keyframes curve each stretch, as a CSS animation does: a frame’s own easing, else the motion’s', () => {
    const pop = defineKeyframes(
      [
        { at: 0, scale: 1, easing: 'inOutQuad' },
        { at: 0.1, scale: 0.7 },
        { at: 1, scale: 1 },
      ],
      'pop',
    );
    const r = mount(Text('x').testID('glyph').keyframes(pop, 0));
    update(r, Text('x').testID('glyph').keyframes(pop, 1));
    expect(played[played.length - 1]).toMatchObject({
      target: 'glyph',
      frames: [
        { offset: 0, easing: 'cubic-bezier(0.455,0.03,0.515,0.955)', transform: 'scale(1)' },
        { offset: 0.1, easing: 'cubic-bezier(0.16,1,0.3,1)', transform: 'scale(0.7)' },
        { offset: 1, easing: 'cubic-bezier(0.16,1,0.3,1)', transform: 'scale(1)' },
      ],
      options: { duration: 300, fill: 'none' },
    });
  });

  it('.animation() is an inline CSS transition on the host: geometry and opacity', () => {
    const r = mount(VStack().scale('dip').animation('slide'));
    const [box] = all(r, 'View');
    expect(flat(box?.props.style)).toMatchObject({
      transform: [{ scale: 0.7 }],
      transitionProperty: 'transform, opacity',
      transitionDuration: '200ms',
      transitionTimingFunction: 'cubic-bezier(0.25,0.1,0.25,1)',
    });
    expect(box?.props.dataSet).toBeUndefined();
  });

  it('the scope reaches a view() body inside it: its change is the same CSS transition', () => {
    const Dot = view(function Dot({ size }: { size: 'full' | 'dip' }) {
      return VStack().scale(size).testID('dot');
    });
    const chain = (value: number, size: 'full' | 'dip') =>
      HStack(Dot({ size })).animation('slide', value);
    const r = mount(chain(1, 'full'));
    update(r, chain(2, 'dip'));
    const dot = all(r, 'View').find((box) => box.props.testID === 'dot');
    expect(flat(dot?.props.style)).toMatchObject({
      transform: [{ scale: 0.7 }],
      transitionProperty: 'transform, opacity',
      transitionDuration: '200ms',
    });
  });

  it('.animatesColors() adds the colours, and marks the host for a theme switch', () => {
    const r = mount(VStack().scale('dip').animation('slide').animatesColors());
    const [box] = all(r, 'View');
    expect(flat(box?.props.style)).toMatchObject({
      transitionProperty:
        'transform, opacity, color, background-color, border-color, outline-color',
    });
    // While the provider applies a switch, the mark holds this host to its transform and opacity.
    expect(box?.props.dataSet).toEqual({ bloomColorTransition: '' });
  });

  it('a loop is element.animate() that repeats forever, on its own motion', () => {
    mount(VStack(Text('a')).testID('spinner').repeatForever('spin'));
    expect(played).toEqual([
      expect.objectContaining({
        target: 'spinner',
        frames: [
          { offset: 0, easing: 'cubic-bezier(0,0,1,1)', transform: 'rotate(0deg)' },
          { offset: 1, easing: 'cubic-bezier(0,0,1,1)', transform: 'rotate(360deg)' },
        ],
        options: { duration: 1000, fill: 'none', iterations: Number.POSITIVE_INFINITY },
      }),
    ]);
  });

  it('a pulse is Tailwind’s: half opacity at the midpoint, two seconds on its curve', () => {
    mount(VStack(Text('a')).testID('pulse').repeatForever('pulse'));
    const curve = 'cubic-bezier(0.4,0,0.6,1)';
    expect(played[0]).toMatchObject({
      frames: [
        { offset: 0, easing: curve, opacity: 1 },
        { offset: 0.5, easing: curve, opacity: 0.5 },
        { offset: 1, easing: curve, opacity: 1 },
      ],
      options: { duration: 2000, iterations: Number.POSITIVE_INFINITY },
    });
  });

  it('a delay waits before what the view plays; a delayed insertion holds its first frame', () => {
    mount(VStack([Text('a').testID('a').transition(rise).delay('normal').id('a')]));
    expect(played[0]?.options).toEqual({ duration: 300, fill: 'backwards', delay: 200 });
    const r = mount(VStack().scale('dip').animation('slide').delay('instant'));
    expect(flat(all(r, 'View')[0]?.props.style)).toMatchObject({
      transitionDuration: '200ms',
      transitionDelay: '100ms',
    });
  });

  it('an anchor is the moving box’s transform-origin', () => {
    const r = mount(VStack().scale('dip').anchor('bottom-trailing').animation('slide'));
    expect(flat(all(r, 'View')[0]?.props.style)).toMatchObject({
      transform: [{ scale: 0.7 }],
      transformOrigin: 'bottom right',
    });
  });

  it('press feedback is Bloom’s press class: a touch press, never a mouse or reduced motion', () => {
    const r = mount(
      HStack(Text('a'))
        .onPress(() => {})
        .pressScale(),
    );
    const [host] = all(r, 'Pressable');
    expect(flat(host?.props.style)).toMatchObject({
      $$css: true,
      bloomPressScale: 'bloom-press-scale',
    });
    expect(host?.props.onPressIn).toBeUndefined();
  });
});

describe('on the web, a numeric roll is the Web Animations API on each changed place', () => {
  const count = (n: number, press: number) =>
    Text(String(n)).contentTransition('numeric', n).animation('roll', press);

  it('each changed character’s old piece leaves and its new one arrives; the rest stay', () => {
    const r = mount(count(19, 0));
    played.length = 0;
    update(r, count(20, 1));
    // Two places changed: each plays its incoming and its outgoing half.
    expect(played).toHaveLength(4);
    expect(played[0]?.frames).toEqual([
      expect.objectContaining({ offset: 0, opacity: 0, transform: 'translateY(10px)' }),
      expect.objectContaining({ offset: 1, opacity: 1, transform: 'translateY(0px)' }),
    ]);
    expect(played[1]?.options).toMatchObject({ fill: 'forwards' });
    expect(all(r, 'Text').map((text) => text.props.children)).toEqual(['2', '1', '0', '9']);
    act(() => played[0]?.onfinish?.());
    expect(all(r, 'Text').map((text) => text.props.children)).toEqual(['20']);
    expect(flat(all(r, 'Text')[0]?.props.style)).toBeDefined();
  });
});

describe('on the web, a mapped value follows its value as it is written', () => {
  it('each write of the value writes the mapped one, through the range, held at the ends', () => {
    let y!: MotionValue;
    let s!: MotionValue;
    function Sheet() {
      y = useMotionValue(0);
      s = useMappedValue(y, [0, 300], [1, 0.9]);
      return toElement(VStack(Text('t')).scale(s).drag(y, { min: 0 }));
    }
    const box = { ...element('box'), style: {} as Record<string, string> };
    act(() => {
      TestRenderer.create(
        createElement(PaintContext.Provider, { value: LIGHT }, createElement(Sheet)),
        { createNodeMock: () => box },
      );
    });
    expect(getMotionValue(s)).toBe(1);
    act(() => setMotionValue(y, 150));
    expect(getMotionValue(s)).toBeCloseTo(0.95);
    // The bound view is restyled directly, with no render.
    expect(box.style.transform).toContain('scale(0.95');
    act(() => setMotionValue(y, 600));
    expect(getMotionValue(s)).toBeCloseTo(0.9);
  });
});

describe('on the web, a matched view between screens flies with element.animate()', () => {
  it('the copy over every screen plays the move from the other view’s frame', () => {
    const photos = transitionNamespace();
    const rects: Record<string, { x: number; y: number; width: number; height: number }> = {
      thumb: { x: 10, y: 100, width: 40, height: 40 },
      hero: { x: 0, y: 0, width: 320, height: 160 },
    };
    const measured = (node: ReactElement) => {
      const { testID } = node.props as { testID?: string };
      return { ...element(testID ?? 'box'), getBoundingClientRect: () => rects[testID ?? ''] };
    };
    const at = (testID: string) =>
      VStack().testID(testID).matchedGeometry('p', photos).animation('expand');
    const open = (node: Child) => {
      let renderer!: ReactTestRenderer;
      act(() => {
        renderer = TestRenderer.create(
          createElement(PaintContext.Provider, { value: LIGHT }, toElement(node)),
          { createNodeMock: measured },
        );
      });
      return renderer;
    };
    open(at('thumb'));
    played.length = 0;
    const detail = open(at('hero'));
    expect(detail.root.findAllByType('Portal' as never)).toHaveLength(1);
    const flight = played.find((animation) => animation.target === 'hero');
    expect(flight?.options).toMatchObject({ fill: 'forwards' });
    expect((flight?.frames as Record<string, unknown>[])[0]).toMatchObject({
      offset: 0,
      transform: 'translateX(10px) translateY(100px) scaleX(0.125) scaleY(0.25)',
    });
  });
});
