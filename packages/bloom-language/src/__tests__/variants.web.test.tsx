import { createElement } from 'react';
import TestRenderer, {
  act,
  type ReactTestInstance,
  type ReactTestRenderer,
} from 'react-test-renderer';

import { LIGHT, PaintContext } from './support/bloom-theme';
import { Avatar, Button, HStack, Icon, Text, VStack } from '../primitives';
import { COLORS, VARIANT_SELECTORS } from '../generated/spec.generated';
import { toElement } from '../render';
import { defineTokens } from '../tokens';
import type { Child } from '../node';
import { webClasses, webSheet } from '../web-classes';

/** The class table and the sheet, as the runtime expands them. */
const WEB_CLASS: Readonly<Record<string, string>> = Object.fromEntries(webClasses());
const WEB_SHEET = webSheet();
import { adoptVariantClasses, variantSheet } from '../web-sheet';
import { adoptStyleSheet, PRESS_HOST_CLASS } from '@oxy.so/bloom/styles';

jest.mock('react-native', () => ({
  ...jest.requireActual('react-native'),
  Platform: { OS: 'web', select: <T,>(spec: { web?: T; default?: T }) => spec.web ?? spec.default },
}));

jest.mock('@oxy.so/bloom/styles', () => ({
  ...jest.requireActual('@oxy.so/bloom/styles'),
  adoptStyleSheet: jest.fn(),
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const consoleError = console.error;
beforeAll(() => {
  jest.spyOn(console, 'error').mockImplementation((...args: unknown[]) => {
    if (String(args[0]).includes('react-test-renderer is deprecated')) return;
    consoleError(...args);
  });
});

/** The text the variant sheet of `condition` was last adopted with. */
function adoptedText(condition: string): string | undefined {
  const calls = (adoptStyleSheet as jest.Mock).mock.calls.filter(
    ([id]) => id === `bloom-language-${condition}`,
  );
  return calls[calls.length - 1]?.[1];
}

function mount(node: Child): ReactTestRenderer {
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      createElement(PaintContext.Provider, { value: LIGHT }, toElement(node)),
    );
  });
  return renderer;
}

describe('on the web, a variant is the same class under its condition’s CSS', () => {
  it('a breakpoint variant is a second class, keyed apart from the base so both stay', () => {
    const stack = mount(
      VStack(Text('a'))
        .padding('sm')
        .when('md', (v) => v.padding('lg')),
    ).root.findByType('View' as never);
    expect(stack.props.style).toMatchObject({
      $$css: true,
      paddingTop: WEB_CLASS['paddingTop:8'],
      'paddingTop@md': `${WEB_CLASS['paddingTop:16']}-md`,
    });
  });

  it('a state variant’s view carries the anchor its selectors start from', () => {
    const r = mount(
      HStack(Text('a'))
        .onPress(() => {})
        .when('hovered', (v) => v.background('surface')),
    );
    const press = r.root.findByType('Pressable' as never);
    expect(press.props.style).toEqual([
      {
        $$css: true,
        flexDirection: WEB_CLASS['flexDirection:row'],
        'backgroundColor@hovered': `${WEB_CLASS['backgroundColor:@surface']}-hovered`,
      },
      { $$css: true, bloomPressHost: PRESS_HOST_CLASS },
      { $$css: true, blStateAnchor: 'blsg' },
    ]);
  });

  it('every pressable host carries Bloom’s press host class: a hover or press inside it is its own', () => {
    const r = mount(HStack(Text('a')).onPress(() => {}));
    const press = r.root.findByType('Pressable' as never);
    expect(press.props.style).toEqual([
      { $$css: true, flexDirection: WEB_CLASS['flexDirection:row'] },
      { $$css: true, bloomPressHost: PRESS_HOST_CLASS },
    ]);
    // A plain view is no pressable.
    const view = mount(HStack(Text('a'))).root.findByType('View' as never);
    expect(view.props.style).toEqual({
      $$css: true,
      flexDirection: WEB_CLASS['flexDirection:row'],
    });
    // A pressable is that class, or what react-native-web makes focusable (an Embed's Pressable).
    for (const state of ['hovered', 'pressed'] as const)
      expect(VARIANT_SELECTORS[state]).toContain(
        `:not(:has(:is(.${PRESS_HOST_CLASS}, [tabindex="0"]):`,
      );
  });

  it('a child spacing’s variant keeps its rule inside :where(), as Tailwind’s md:space-y does', () => {
    const name = WEB_CLASS['childSpacingY:8'] as string;
    const rule =
      '{--tw-space-y-reverse:0;margin-block-start:calc(8px * var(--tw-space-y-reverse));margin-block-end:calc(8px * calc(1 - var(--tw-space-y-reverse)));}';
    expect(WEB_SHEET).toContain(`:where(.${name} > :not(:last-child))${rule}`);
    expect(variantSheet('md', [name])).toBe(
      `@media (min-width: 768px){:where(.${name}-md > :not(:last-child))${rule}}`,
    );
  });
  it('a variant sheet puts each class under its condition’s CSS', () => {
    const name = WEB_CLASS['paddingTop:16'] as string;
    expect(variantSheet('md', [name])).toBe(
      `@media (min-width: 768px){.${name}-md{padding-top:16px;}}`,
    );
    expect(variantSheet('dark', [name])).toBe(`.dark .${name}-dark{padding-top:16px;}`);
    expect(variantSheet('hovered', [name])).toBe(
      `${VARIANT_SELECTORS.hovered.replaceAll('&', `.${name}-hovered`)}{padding-top:16px;}`,
    );
    expect(VARIANT_SELECTORS.hovered).toBe(
      '&:is(.blsg:hover:where(:not(:has(:is(.blsp, [tabindex="0"]):hover))), .blsg:hover:where(:not(:has(:is(.blsp, [tabindex="0"]):hover))) *):where(:not(.blsg:hover:where(:not(:has(:is(.blsp, [tabindex="0"]):hover))) .blsg, .blsg:hover:where(:not(:has(:is(.blsp, [tabindex="0"]):hover))) .blsg *))',
    );
  });

  it('a variant sheet holds only the classes it is given, in the generated sheet’s order', () => {
    const top = WEB_CLASS['paddingTop:16'] as string;
    const width = WEB_CLASS['borderWidth:1'] as string;
    const sheet = variantSheet('md', [top, width, top]);
    expect(sheet.match(/-md\{/g)).toHaveLength(2);
    // react-native-web's precedence: the shorthand group before a longhand.
    expect(WEB_SHEET.indexOf(`.${width}{`)).toBeLessThan(WEB_SHEET.indexOf(`.${top}{`));
    expect(sheet.indexOf(`.${width}-md`)).toBeLessThan(sheet.indexOf(`.${top}-md`));
    expect(variantSheet('md', [])).toBe('');
  });

  it('a rendered variant puts exactly its own rules on the page', () => {
    adoptVariantClasses('lg', []);
    const before = adoptedText('lg');
    expect(before).toBe('');
    mount(
      VStack(Text('a'))
        .padding('sm')
        .when('lg', (v) => v.padding('lg')),
    );
    const sheet = adoptedText('lg') ?? '';
    expect(sheet.match(/-lg\{/g)).toHaveLength(4);
    for (const edge of ['Top', 'Bottom', 'Start', 'End'])
      expect(sheet).toContain(`.${WEB_CLASS[`padding${edge}:16`]}-lg{`);
  });

  it('a Bloom component takes its variants in its own style object, its roles their CSS variables', () => {
    const r = mount(
      Avatar('a.png')
        .background('surface')
        .when('dark', (v) => v.background('popover')),
    );
    const [avatar] = r.root.findAll((node) => (node.type as unknown) === 'BloomAvatar');
    expect(avatar?.props.style).toEqual({ backgroundColor: COLORS.surface.web });
    expect(r.root.findAll((node) => (node.type as unknown) === 'View')).toHaveLength(0);
  });

  it('a Bloom component’s state variant is read in JS from its own press, with no anchor class', () => {
    const r = mount(
      Button(Text('Save'))
        .onPress(() => {})
        .when('pressed', (v) => v.opacity('70')),
    );
    const button = (): ReactTestInstance =>
      r.root.find((node) => (node.type as unknown) === 'BloomButton');
    expect(button().props.style).toBeUndefined();
    act(() => button().props.onPressIn());
    expect(button().props.style).toEqual({ opacity: 0.7 });
    act(() => button().props.onPressOut());
    expect(button().props.style).toBeUndefined();
  });
});

describe('a Bloom component’s focus variant answers a keyboard’s focus, as a view’s does', () => {
  it('a focus the browser shows (:focus-visible) holds it; a click’s focus does not', () => {
    const r = mount(
      Button(Text('Save'))
        .onPress(() => {})
        .when('focused', (v) => v.opacity('70')),
    );
    const button = (): ReactTestInstance =>
      r.root.find((node) => (node.type as unknown) === 'BloomButton');
    const focus = (visible: boolean) => ({
      currentTarget: { matches: (selector: string) => selector === ':focus-visible' && visible },
    });
    act(() => button().props.onFocus(focus(false)));
    expect(button().props.style).toBeUndefined();
    act(() => button().props.onBlur());
    act(() => button().props.onFocus(focus(true)));
    expect(button().props.style).toEqual({ opacity: 0.7 });
    act(() => button().props.onBlur());
    expect(button().props.style).toBeUndefined();
  });
});

describe('a class react-native-web writes as two rules varies as two', () => {
  it('no hit testing reaches the children under its condition too', () => {
    const name = WEB_CLASS['pointerEvents:none'] as string;
    const sheet = variantSheet('hovered', [name]);
    const at = (rest: string) =>
      VARIANT_SELECTORS.hovered.replaceAll('&', `.${name}-hovered${rest}`);
    // The children's rule comes first in the generated sheet, so it does here.
    expect(sheet).toBe(
      `${at('>*')}{pointer-events:none;}\n${at('')}{pointer-events:none!important;}`,
    );
    expect(variantSheet('md', [name])).toContain(`.${name}-md>*{pointer-events:none;}`);
  });
});

describe('a variant inside a variant is both conditions’ CSS', () => {
  it('a breakpoint and a state: the state’s selector inside the query', () => {
    const r = mount(
      HStack(Text('a'))
        .onPress(() => {})
        .when('md', (v) => v.when('hovered', (h) => h.padding('lg'))),
    );
    const press = r.root.findByType('Pressable' as never);
    const name = WEB_CLASS['paddingTop:16'] as string;
    expect((press.props.style as Record<string, unknown>[])[0]).toMatchObject({
      'paddingTop@md+hovered': `${name}-md-hovered`,
    });
    const sheet = variantSheet('md+hovered', [name]);
    const own = VARIANT_SELECTORS.hovered.replace('&', `.${name}-md-hovered`);
    expect(sheet).toBe(`@media (min-width: 768px){${own}{padding-top:16px;}}`);
  });

  it('the scheme around a state; two states answer one anchor, the nearest', () => {
    const name = WEB_CLASS['paddingTop:16'] as string;
    const hovered = (inner: string) => VARIANT_SELECTORS.hovered.replace('&', inner);
    const pressed = (inner: string) => VARIANT_SELECTORS.pressed.replace('&', inner);
    expect(variantSheet('dark+hovered', [name])).toBe(
      `${VARIANT_SELECTORS.dark.replace('&', hovered(`.${name}-dark-hovered`))}{padding-top:16px;}`,
    );
    expect(variantSheet('hovered+pressed', [name])).toBe(
      `${pressed(hovered(`.${name}-hovered-pressed`))}{padding-top:16px;}`,
    );
  });
});

describe('on the web geometry is a custom property per component, composed by one transform', () => {
  it('a hover’s scale sets only its component; the view’s one transform composes them', () => {
    const r = mount(
      HStack(Text('a'))
        .onPress(() => {})
        .offset({ y: '-xs' })
        .when('hovered', (v) => v.scale('105')),
    );
    const press = r.root.findByType('Pressable' as never);
    expect(press.props.style).toEqual([
      {
        $$css: true,
        flexDirection: WEB_CLASS['flexDirection:row'],
        translateY: WEB_CLASS['translateY:-4'],
        scale: WEB_CLASS['scale:1'],
        transform: WEB_CLASS['transform:translateY+scale'],
        'scale@hovered': `${WEB_CLASS['scale:1.05']}-hovered`,
      },
      { $$css: true, bloomPressHost: PRESS_HOST_CLASS },
      { $$css: true, blStateAnchor: 'blsg' },
    ]);
    const rule = (key: string) =>
      WEB_SHEET.split('\n').find((line) => line.startsWith(`.${WEB_CLASS[key]}{`));
    expect(rule('transform:translateY+scale')).toBe(
      `.${WEB_CLASS['transform:translateY+scale']}{transform:translateY(var(--bl-ty)) scale(var(--bl-s));}`,
    );
    expect(rule('translateY:-4')).toBe(`.${WEB_CLASS['translateY:-4']}{--bl-ty:-4px;}`);
    const scale = WEB_CLASS['scale:1.05'] as string;
    expect(variantSheet('hovered', [scale])).toBe(
      `${VARIANT_SELECTORS.hovered.replace('&', `.${scale}-hovered`)}{--bl-s:1.05;}`,
    );
  });

  it('resting geometry is the same classes, with no variant', () => {
    const stack = mount(VStack(Text('a')).rotation('45').anchor('top-leading')).root.findByType(
      'View' as never,
    );
    expect(stack.props.style).toEqual({
      $$css: true,
      rotate: WEB_CLASS['rotate:45'],
      transform: WEB_CLASS['transform:rotate'],
      transformOrigin: WEB_CLASS['transformOrigin:top left'],
    });
  });
});

describe('on the web an icon’s varied ink is CSS', () => {
  it('the glyph paints currentColor; its colour and the variant’s are classes', () => {
    const Glyph = (props: object) => createElement('Glyph', props);
    const r = mount(
      HStack(Icon(Glyph))
        .onPress(() => {})
        .foreground('muted')
        .when('hovered', (v) => v.foreground('primary')),
    );
    const glyph = r.root.findByType('Glyph' as never);
    expect(glyph.props.fill).toBe('currentColor');
    expect(glyph.props.style).toEqual({
      $$css: true,
      color: WEB_CLASS['color:@muted'],
      'color@hovered': `${WEB_CLASS['color:@primary']}-hovered`,
    });
  });
});

describe('on the web, a variant value with no class is picked in JS', () => {
  it('an app colour under when(): the box tracks its state and paints it, anchoring the CSS inside', () => {
    const brand = defineTokens({ color: { brand: '#1877f2' } }).color.brand;
    const r = mount(
      HStack(
        Text('a'),
        VStack(Text('b'))
          .onPress(() => {})
          .when('hovered', (v) => v.background('surface')),
      )
        .onPress(() => {})
        .background('surface')
        .when('pressed', (v) => v.background(brand)),
    );
    const outer = () => r.root.findAllByType('Pressable' as never)[0] as ReactTestInstance;
    const flat = (style: unknown) => [style].flat(4).filter(Boolean) as Record<string, unknown>[];
    const painted = () => Object.assign({}, ...flat(outer().props.style).filter((s) => !s.$$css));
    // At rest its fill is the role's variable; the anchor and the press host's class come with it.
    expect(painted().backgroundColor).toBe(COLORS.surface.web);
    expect(flat(outer().props.style)).toEqual(
      expect.arrayContaining([
        { $$css: true, blStateAnchor: 'blsg' },
        { $$css: true, bloomPressHost: PRESS_HOST_CLASS },
      ]),
    );
    act(() => outer().props.onPressIn());
    expect(painted().backgroundColor).toBe('#1877f2');
    act(() => outer().props.onPressOut());
    expect(painted().backgroundColor).toBe(COLORS.surface.web);
    // The pressable inside keeps its own classes: its hover is CSS under the outer anchor.
    const inner = r.root.findAllByType('Pressable' as never)[1] as ReactTestInstance;
    expect(flat(inner.props.style)[0]).toMatchObject({
      'backgroundColor@hovered': `${WEB_CLASS['backgroundColor:@surface']}-hovered`,
    });
  });
});
