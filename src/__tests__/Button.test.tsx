import { RiCloseLine as DismissActionIcon } from '../icons/remix/RiCloseLine';
import React from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import { Stop } from 'react-native-svg';
import { act, fireEvent, render } from '@testing-library/react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { BloomScope } from '../appearance/BloomScope';
import { useTheme } from '../theme/use-theme';
import type { Theme } from '../theme/types';
import { Button } from '../button';
import {
  BUTTON_GEOMETRY,
  BUTTON_RADIUS,
  resolveButtonPalette,
  resolveLinkButtonPalette,
} from '../button/shared';
import { TYPE_SCALE } from '../typography/scale';
import { pressHost } from './support/press-host';
import { renderedChildren, resolvedStyle, hostNodes } from './support/rendered-style';

function renderWithTheme(ui: React.ReactElement) {
  return render(
    <BloomThemeProvider mode="light" colorPreset="teal">
      {ui}
    </BloomThemeProvider>,
  );
}

/** Read the live resolved theme the same way `Button` does. */
function captureTheme(): Theme {
  let captured: Theme | undefined;
  function Probe() {
    captured = useTheme();
    return null;
  }
  renderWithTheme(<Probe />);
  if (!captured) throw new Error('theme probe never rendered');
  return captured;
}

describe('Button', () => {
  it('announces background work without disabling presses, while loading and disabled still block them', () => {
    const onPress = jest.fn();
    const api = renderWithTheme(
      <Button aria-busy onPress={onPress} testID="busy">
        Play
      </Button>,
    );
    expect(api.getByTestId('busy').props['aria-busy']).toBe(true);
    expect(api.getByTestId('busy').props.accessibilityState.busy).toBe(true);
    api.getByTestId('busy').props.onPress?.();
    expect(onPress).toHaveBeenCalledTimes(1);
    api.rerender(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <Button aria-busy disabled onPress={onPress} testID="busy">
          Play
        </Button>
      </BloomThemeProvider>,
    );
    api.getByTestId('busy').props.onPress?.();
    expect(onPress).toHaveBeenCalledTimes(1);
    api.rerender(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <Button aria-busy={false} loading onPress={onPress} testID="busy">
          Play
        </Button>
      </BloomThemeProvider>,
    );
    expect(api.getByTestId('busy').props['aria-busy']).toBe(true);
    api.getByTestId('busy').props.onPress?.();
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('renders noninteractive visuals with shared geometry and no press target', () => {
    const onPress = jest.fn();
    const api = renderWithTheme(
      <Button
        interactive={false}
        onPress={onPress}
        onHoverIn={onPress}
        size={48}
        iconOnly
        testID="visual"
      >
        ▶
      </Button>,
    );
    const host = api.getByTestId('visual', { includeHiddenElements: true });
    expect(host.props.role).toBeUndefined();
    expect(host.props.accessibilityRole).toBeUndefined();
    expect(host.props.onPress).toBeUndefined();
    expect(host.props.onHoverIn).toBeUndefined();
    expect(host.props.focusable).toBe(false);
    expect(host.props['aria-hidden']).toBe(true);
    expect(resolvedStyle(host.props.style).width).toBe(48);
    host.props.onPress?.();
    expect(onPress).not.toHaveBeenCalled();
    api.rerender(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <Button interactive={false} accessibilityLabel="Playing" testID="visual">
          ▶
        </Button>
      </BloomThemeProvider>,
    );
    expect(api.getByTestId('visual').props.role).toBe('img');
    expect(api.getByTestId('visual').props['aria-hidden']).toBe(false);
  });

  it.each([undefined, false, 'false', true, 'page', 'step', 'location', 'date', 'time'] as const)(
    'announces current=%s through the native selected trait without inventing a toggle',
    (current) => {
      const api = renderWithTheme(
        <Button href="/orders" testID="current" aria-current={current}>
          Orders
        </Button>,
      );
      const host = api.getByTestId('current');
      expect(host.props.accessibilityRole).toBe('link');
      expect(host.props['aria-pressed']).toBeUndefined();
      expect(host.props.accessibilityState.selected).toBe(
        current === undefined ? undefined : current !== false && current !== 'false',
      );
    },
  );

  it("forwards the caller's accessibility value and actions to the native control", () => {
    const onAction = jest.fn();
    const api = renderWithTheme(
      <Button
        testID="dock-icon"
        accessibilityLabel="Dropsea"
        accessibilityValue={{ text: 'running' }}
        accessibilityActions={[{ name: 'longpress', label: 'Show menu' }]}
        onAccessibilityAction={(event) => onAction(event.nativeEvent.actionName)}
      >
        Dropsea
      </Button>,
    );
    const host = api.getByTestId('dock-icon');
    // Spelled flat; React Native's Pressable folds it into the view's value.
    expect(host.props['aria-valuetext']).toBe('running');
    expect(host.props.accessibilityActions).toEqual([{ name: 'longpress', label: 'Show menu' }]);
    fireEvent(host, 'accessibilityAction', { nativeEvent: { actionName: 'longpress' } });
    expect(onAction).toHaveBeenCalledWith('longpress');
  });

  it('keeps an explicit native toggle state authoritative when current is also supplied', () => {
    const api = renderWithTheme(
      <Button testID="current" aria-current="page" pressed={false}>
        Orders
      </Button>,
    );
    expect(api.getByTestId('current').props.accessibilityState.selected).toBe(false);
  });

  it('uses an exact flat fill in the native control and retains a paired label', () => {
    const api = renderWithTheme(
      <Button
        material="flat"
        colors={{ background: '#123456', foreground: '#ffffff' }}
        testID="flat"
      >
        Flat
      </Button>,
    );
    expect(resolvedStyle(api.getByTestId('flat').props.style).backgroundColor).toBe('#123456');
    expect(api.UNSAFE_queryAllByType(Stop)).toHaveLength(0);
    const palette = resolveButtonPalette(
      'solid',
      captureTheme(),
      'accent',
      { background: 'rgba(18,52,86,.5)', foreground: '#ffffff' },
      undefined,
      'flat',
    );
    expect(palette.rest.background).toBe('rgba(18,52,86,.5)');
    expect(palette.hover.background).toMatch(/, 0.5\)$/);
    expect(palette.active.foreground).toBe('#ffffff');
    expect(palette.shadow).toBe(false);
  });

  it('renders children as text', () => {
    const { getByText } = renderWithTheme(<Button>Click me</Button>);
    expect(getByText('Click me')).toBeTruthy();
  });

  it('keeps arrays and fragments of raw text in a native Text host', () => {
    const { getByText } = renderWithTheme(
      <Button>{['Hello', <React.Fragment key="tail"> world</React.Fragment>]}</Button>,
    );
    expect(getByText('Hello world')).toBeTruthy();
  });

  it('keeps custom layout children outside Text hosts', () => {
    const { getByTestId } = renderWithTheme(
      <Button>
        <View testID="custom-content">
          <Text>Custom</Text>
        </View>
      </Button>,
    );
    let parent = getByTestId('custom-content').parent;
    while (parent) {
      expect(parent.type).not.toBe(Text);
      parent = parent.parent;
    }
  });

  it('calls onPress when pressed', () => {
    const onPress = jest.fn();
    const { getByTestId } = renderWithTheme(
      <Button testID="btn" onPress={onPress}>
        Press
      </Button>,
    );
    // Through `pressHost`, not a bare `fireEvent.press(getByText('Press'))`:
    // that walks up past the button to `<Button onPress={…}>` in this file's own
    // JSX and reports a call the component had no part in.
    pressHost(getByTestId('btn'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('supports testID prop', () => {
    const { getByTestId } = renderWithTheme(<Button testID="my-button">Test</Button>);
    expect(getByTestId('my-button')).toBeTruthy();
  });

  it('has accessibilityRole button set on the Pressable', () => {
    const { getByTestId } = renderWithTheme(<Button testID="a11y-btn">A11y</Button>);
    const btn = getByTestId('a11y-btn');
    expect(btn.props.accessibilityRole).toBe('button');
  });

  it('applies accessibilityLabel', () => {
    const { getByLabelText } = renderWithTheme(
      <Button accessibilityLabel="Save changes">Save</Button>,
    );
    expect(getByLabelText('Save changes')).toBeTruthy();
  });

  it('sets disabled accessibility state', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="dis-btn" disabled>
        Disabled
      </Button>,
    );
    const btn = getByTestId('dis-btn');
    // The `disabled` PROP is what carries this to both platforms: React Native
    // folds it into `accessibilityState`, and react-native-web's `Pressable`
    // derives `aria-disabled` from it (overwriting any the caller passes, so
    // the prop is the only spelling that works there).
    expect(btn.props.disabled).toBe(true);
  });

  it('keeps children mounted when loading so width is preserved', () => {
    const { UNSAFE_queryAllByType } = renderWithTheme(<Button loading>Submit</Button>);
    // The text node remains in the tree even though it is visually hidden.
    const texts = UNSAFE_queryAllByType(Text);
    const hasSubmit = texts.some((node) =>
      Array.isArray(node.props.children)
        ? node.props.children.includes('Submit')
        : node.props.children === 'Submit',
    );
    expect(hasSubmit).toBe(true);
  });

  it('disables the underlying Pressable when loading', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="loading-btn" loading>
        Submit
      </Button>,
    );
    const btn = getByTestId('loading-btn');
    expect(btn.props.disabled).toBe(true);
  });

  it.each(['ios', 'android'] as const)(
    'keeps composed labels exposed to %s accessibility while loading',
    (platform) => {
      jest.replaceProperty(Platform, 'OS', platform);
      const ui = (loading: boolean) => (
        <BloomThemeProvider mode="light" colorPreset="teal">
          <Button loading={loading} testID="named-loading">
            <Text>Publish </Text>
            <Text>draft</Text>
          </Button>
        </BloomThemeProvider>
      );
      const api = render(ui(false));
      const label = api.getByText('Publish ');
      api.rerender(ui(true));
      const button = api.getByTestId('named-loading');
      expect(button.props.accessibilityState).toMatchObject({ busy: true, disabled: true });
      for (let node = api.getByText('Publish '); node; node = node.parent!) {
        expect(node.props.accessibilityElementsHidden).not.toBe(true);
        expect(node.props.importantForAccessibility).not.toBe('no-hide-descendants');
      }
      expect(api.getByText('Publish ')).toBe(label);
      api.rerender(ui(false));
      expect(api.getByTestId('named-loading').props.disabled).toBe(false);
      jest.restoreAllMocks();
    },
  );

  it('marks loading state as busy + disabled', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="busy-btn" loading>
        Submit
      </Button>,
    );
    const btn = getByTestId('busy-btn');
    // `aria-busy` rather than `accessibilityState.busy`, which react-native-web
    // drops — this is also what `Button.web.tsx` emits, so both forks announce
    // the same thing. React Native folds it back into `accessibilityState`.
    expect(btn.props['aria-busy']).toBe(true);
    expect(btn.props.disabled).toBe(true);
  });
});

// Regression: the native button used to render its `Pressable` inside an
// unstyled `Animated.View` that existed only to hold the press-scale transform.
// That wrapper — not the pressable — was the flex child of whatever laid the
// button out, and it hugged its content, so `className="flex-1"` (and every
// other layout the caller expressed) applied inside a box that never grew. The
// web fork renders one real `<button>` and has always behaved. Nothing errored;
// consumers wrapped each Bloom `Button` in their own `<View>` to compensate.
describe('layout: the button IS the node its parent lays out', () => {
  it('renders the pressable as its outermost node — no wrapper in between', () => {
    const { toJSON } = renderWithTheme(
      <View testID="host">
        <Button testID="btn" style={{ flex: 1 }}>
          Wide
        </Button>
      </View>,
    );
    const rendered = renderedChildren(toJSON(), 'host');
    expect(rendered).toHaveLength(1);
    // The single node the parent lays out is the pressable itself — the one
    // carrying the a11y role, the handlers and the button's own box.
    expect(rendered[0]?.props.testID).toBe('btn');
    expect(rendered[0]?.props.accessibilityRole).toBe('button');
  });

  it('lands the caller style on that same node, beside the button box', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="btn" style={{ flex: 1 }}>
        Wide
      </Button>,
    );
    const style = getByTestId('btn').props.style;
    expect(resolvedStyle(style).flex).toBe(1);
    // Same node, so a layout style and the button's visuals cannot diverge. The
    // radius is read from the geometry table rather than restated: what this
    // asserts is that the button's BOX is on the classed node.
    expect(resolvedStyle(style).borderRadius).toBe(BUTTON_RADIUS);
  });

  // There is no press scale: a press is the active paint alone, so nothing
  // may put a transform on the button.
  it('never scales on press', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="btn" onPress={() => {}}>
        Press
      </Button>,
    );
    pressHost(getByTestId('btn'));
    expect(resolvedStyle(getByTestId('btn').props.style).transform).toBeUndefined();
  });

  it('keeps the caller style winning over the button box', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="btn" style={{ minHeight: 0, paddingHorizontal: 2 }}>
        Tight
      </Button>,
    );
    const style = resolvedStyle(getByTestId('btn').props.style);
    expect(style.minHeight).toBe(0);
    expect(style.paddingHorizontal).toBe(2);
  });

  // Regression: the icon variant used to get its chrome from a DEFAULT
  // `className` that the caller's own `className` replaced outright, so
  // `<IconButton className="flex-1" />` shipped transparent and borderless. It
  // now comes from the same resolved tokens `Button.web.tsx` already used.
  it('keeps the icon variant chrome when the caller passes a layout style', () => {
    const theme = captureTheme();
    const palette = resolveButtonPalette('outline', theme, 'neutral');
    const { getByTestId } = renderWithTheme(
      <Button testID="icon" style={{ flex: 1 }} appearance="outline" tone="neutral" />,
    );
    const style = resolvedStyle(getByTestId('icon').props.style);
    expect(style.backgroundColor).toBe('transparent');
    expect(style.borderColor).toBe(palette.rest.border);
    expect(style.borderWidth).toBe(palette.borderWidth);
    expect(style.flex).toBe(1);
  });
});

// `variant="text"` was reported as "shrinks horizontal padding on native but is
// byte-identical to ghost on web". The padding is real and DELIBERATE — `text`
// (and its web alias `link`) is a compact inline affordance, `ghost` is a
// full-size button without a background — and web applies exactly the same 4/8
// override in `Button.web.tsx`'s `containerStyle`; only the variant COLOR table
// entry is shared with ghost there. The one genuine divergence left is
// `minHeight`, which web clears for text/link and native deliberately keeps: a
// finger needs the target, a cursor does not.
describe('variant="text" geometry', () => {
  it('is a compact affordance, not a ghost button', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="txt" appearance="plain" tone="accent">
        Text
      </Button>,
    );
    const style = resolvedStyle(getByTestId('txt').props.style);
    expect(style.paddingVertical).toBeUndefined();
    expect(style.paddingHorizontal).toBe(8);
  });

  it('ghost keeps the full size-config padding', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="ghost" appearance="subtle" tone="accent">
        Ghost
      </Button>,
    );
    const style = resolvedStyle(getByTestId('ghost').props.style);
    expect(style.paddingVertical).toBeUndefined();
    expect(style.paddingHorizontal).toBe(BUTTON_GEOMETRY.md.paddingHorizontal);
  });

  it('keeps the size-config height so the touch target survives', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="txt" appearance="plain" tone="accent">
        Text
      </Button>,
    );
    expect(resolvedStyle(getByTestId('txt').props.style).height).toBe(36);
  });
});

// ---------------------------------------------------------------------------
//  Geometry table — button sizes (`button/shared.ts`)
//
//  Height is FIXED on both forks and the label's line box is centred inside
//  it, so these pin the height, the radius, and that the line box plus the
//  widest border fits — a line height that outgrew the box would clip.
// ---------------------------------------------------------------------------

/** The floor `SIZE_HIT_SLOP` exists to reach — Apple's HIG, and `Checkbox`'s. */
const MIN_TOUCH_TARGET = 44;

/** Android's floor — Material's 48dp. */
const ANDROID_MIN_TOUCH_TARGET = 48;

/** The widest border any variant draws, on each of the two vertical edges. */
const MAX_VERTICAL_BORDER = 2;

const GEOMETRY = [
  { size: 'xs', height: 24, lineHeight: 16, verticalSlop: 10 },
  { size: 'sm', height: 32, lineHeight: 20, verticalSlop: 6 },
  { size: 'md', height: 36, lineHeight: 20, verticalSlop: 4 },
  { size: 'lg', height: 44, lineHeight: 20, verticalSlop: 0 },
] as const;

describe('Button geometry', () => {
  it.each(GEOMETRY)('$size is a $height tall pill', ({ size, height, lineHeight }) => {
    const { getByTestId } = renderWithTheme(
      <Button testID="btn" size={size} appearance="outline" tone="neutral">
        Save changes
      </Button>,
    );
    const style = resolvedStyle(getByTestId('btn').props.style);
    expect(style.height).toBe(height);
    expect(style.borderRadius).toBe(BUTTON_RADIUS);
    expect(lineHeight + MAX_VERTICAL_BORDER).toBeLessThanOrEqual(height);
  });

  // `hitSlop` is read against the `Pressable` element, not the host view:
  // Pressable feeds it to Pressability and never forwards it, so the resolved
  // value is invisible from `getByTestId`.
  it.each(GEOMETRY)(
    '$size reaches the touch-target floor on native, with slop where it must',
    ({ size, height, verticalSlop }) => {
      const { UNSAFE_getByType } = renderWithTheme(
        <Button testID="btn" size={size}>
          Save changes
        </Button>,
      );
      expect(UNSAFE_getByType(Pressable).props.hitSlop).toEqual({
        top: verticalSlop,
        bottom: verticalSlop,
        left: 0,
        right: 0,
      });
      expect(height + 2 * verticalSlop).toBeGreaterThanOrEqual(MIN_TOUCH_TARGET);
    },
  );

  // Android's floor is Material's 48dp, not 44: a `lg` Button (44dp, no slack)
  // used to stop 4dp short of it. The extra is VERTICAL only for row buttons.
  describe('on Android', () => {
    const original = Platform.OS;
    beforeEach(() => {
      Platform.OS = 'android';
    });
    afterEach(() => {
      Platform.OS = original;
    });

    it.each(GEOMETRY)(
      '$size reaches 48dp with vertical slop only',
      ({ size, height, verticalSlop }) => {
        const { UNSAFE_getByType } = renderWithTheme(
          <Button testID="btn" size={size}>
            Save changes
          </Button>,
        );
        const slop = UNSAFE_getByType(Pressable).props.hitSlop;
        expect(slop).toEqual({
          top: verticalSlop + 2,
          bottom: verticalSlop + 2,
          left: 0,
          right: 0,
        });
        expect(height + slop.top + slop.bottom).toBeGreaterThanOrEqual(ANDROID_MIN_TOUCH_TARGET);
      },
    );

    it.each(GEOMETRY)('$size icon square reaches 48dp on both axes', ({ size, height }) => {
      const { UNSAFE_getByType } = renderWithTheme(
        <Button testID="btn" size={size} icon={() => <View />} accessibilityLabel="Add" />,
      );
      const slop = UNSAFE_getByType(Pressable).props.hitSlop;
      expect(height + slop.top + slop.bottom).toBeGreaterThanOrEqual(ANDROID_MIN_TOUCH_TARGET);
      expect(height + slop.left + slop.right).toBeGreaterThanOrEqual(ANDROID_MIN_TOUCH_TARGET);
    });
  });

  it.each(GEOMETRY)('$size icon variant is an unpadded square', ({ size, height }) => {
    const { getByTestId } = renderWithTheme(
      <Button
        testID="btn"
        size={size}
        icon={() => <View testID="glyph" />}
        appearance="outline"
        tone="neutral"
      />,
    );
    const style = resolvedStyle(getByTestId('btn').props.style);
    expect(style.width).toBe(height);
    expect(style.height).toBe(height);
    expect(style.paddingHorizontal).toBe(0);
  });

  it("iconOnly renders the leading icon at the size's glyph size and no label", () => {
    const Glyph = jest.fn((_: { width?: number; height?: number; fill?: string }) => null);
    const { getByTestId, queryByText } = renderWithTheme(
      <Button testID="btn" size="sm" icon={Glyph} accessibilityLabel="Add" />,
    );
    expect(queryByText('Add')).toBeNull();
    expect(Glyph.mock.calls[0]?.[0]).toMatchObject({ width: 16, height: 16 });
    expect(resolvedStyle(getByTestId('btn').props.style).width).toBe(32);
  });

  it('iconOnly wide is a pill 1.5 times as wide as it is tall, not a square', () => {
    const Glyph = jest.fn((_: { width?: number; height?: number; fill?: string }) => null);
    const widths = (['xs', 'sm', 'md', 'lg'] as const).map((size) => {
      const { getByTestId } = renderWithTheme(
        <Button testID="btn" size={size} iconOnly wide icon={Glyph} accessibilityLabel="Add" />,
      );
      const style = resolvedStyle(getByTestId('btn').props.style);
      return [style.width, style.height];
    });
    expect(widths).toEqual([
      [36, 24],
      [48, 32],
      [54, 36],
      [66, 44],
    ]);
  });

  it('a caller hitSlop still replaces the default', () => {
    const slop = { top: 1, bottom: 2, left: 3, right: 4 };
    const { UNSAFE_getByType } = renderWithTheme(
      <Button testID="btn" hitSlop={slop}>
        Save
      </Button>,
    );
    expect(UNSAFE_getByType(Pressable).props.hitSlop).toEqual(slop);
  });
});

describe('Button variants', () => {
  it('delegates inherited and explicit size through every named composition', () => {
    const draw = (size?: 'lg') => (
      <BloomScope size="xs">
        <>
          <Button appearance="solid" tone="accent" testID="primary" size={size}>
            Primary
          </Button>
          <Button appearance="outline" tone="neutral" testID="secondary" size={size}>
            Secondary
          </Button>
          <Button
            appearance="outline"
            tone="neutral"
            iconOnly
            testID="icon"
            size={size}
            icon={() => <Text>+</Text>}
            accessibilityLabel="Add"
          />
          <Button appearance="subtle" tone="accent" testID="ghost" size={size}>
            Ghost
          </Button>
          <Button appearance="solid" tone="neutral" inverted testID="inverse" size={size}>
            Inverse
          </Button>
          <Button appearance="plain" tone="accent" testID="text" size={size}>
            Text
          </Button>
          <Button appearance="outline" tone="neutral" testID="outline" size={size}>
            Outline
          </Button>
          <Button appearance="plain" linkTone="primary" testID="link" size={size}>
            Link
          </Button>
          <Button appearance="solid" tone="danger" testID="destructive" size={size}>
            Delete
          </Button>
        </>
      </BloomScope>
    );
    const ids = [
      'primary',
      'secondary',
      'icon',
      'ghost',
      'inverse',
      'text',
      'outline',
      'destructive',
    ];
    const inherited = renderWithTheme(draw());
    expect(ids.map((id) => resolvedStyle(inherited.getByTestId(id).props.style).height)).toEqual(
      ids.map(() => 24),
    );
    expect(resolvedStyle(inherited.getByText('Link').props.style).fontSize).toBe(
      BUTTON_GEOMETRY.xs.fontSize,
    );

    const explicit = renderWithTheme(draw('lg'));
    expect(ids.map((id) => resolvedStyle(explicit.getByTestId(id).props.style).height)).toEqual(
      ids.map(() => 44),
    );
    expect(resolvedStyle(explicit.getByText('Link').props.style).fontSize).toBe(
      BUTTON_GEOMETRY.lg.fontSize,
    );
  });

  it('PrimaryButton renders without crashing', () => {
    const { getByText } = renderWithTheme(
      <Button appearance="solid" tone="accent">
        Primary
      </Button>,
    );
    expect(getByText('Primary')).toBeTruthy();
  });

  it('SecondaryButton renders without crashing', () => {
    const { getByText } = renderWithTheme(
      <Button appearance="outline" tone="neutral">
        Secondary
      </Button>,
    );
    expect(getByText('Secondary')).toBeTruthy();
  });

  it('IconButton renders without crashing', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="icon-btn" appearance="outline" tone="neutral" />,
    );
    expect(getByTestId('icon-btn')).toBeTruthy();
  });

  it('GhostButton renders without crashing', () => {
    const { getByText } = renderWithTheme(
      <Button appearance="subtle" tone="accent">
        Ghost
      </Button>,
    );
    expect(getByText('Ghost')).toBeTruthy();
  });

  it('TextButton renders without crashing', () => {
    const { getByText } = renderWithTheme(
      <Button appearance="plain" tone="accent">
        Text
      </Button>,
    );
    expect(getByText('Text')).toBeTruthy();
  });
});

// ---------------------------------------------------------------------------
//  IconButton / LinkButton / CloseButton details
// ---------------------------------------------------------------------------

describe('button details', () => {
  it('xs keeps the 2px gap (`gap-0.5` applies to every size)', () => {
    expect(BUTTON_GEOMETRY.xs.gap).toBe(2);
  });

  it('labels use the type ramp step, in Inter', () => {
    const { getByText } = renderWithTheme(<Button size="xs">Go</Button>);
    const style = resolvedStyle(getByText('Go').props.style);
    expect(style).toMatchObject({
      fontSize: 12,
      lineHeight: 16,
      letterSpacing: 0.15,
      fontWeight: '600',
    });
    expect(style.fontFamily).toBe('Inter');
  });

  it('a bordered medium icon-only button grows with its border (38 × 36)', () => {
    const { getByTestId } = renderWithTheme(
      <Button
        testID="btn"
        icon={() => null}
        accessibilityLabel="Add"
        appearance="outline"
        tone="neutral"
      />,
    );
    const style = resolvedStyle(getByTestId('btn').props.style);
    expect(style.width).toBe(36);
    expect(style.height).toBe(36);
  });

  it('IconButton takes an icon COMPONENT and draws it 16px at small', () => {
    const Glyph = jest.fn((_: { width?: number; height?: number; fill?: string }) => null);
    renderWithTheme(
      <Button
        size="sm"
        icon={Glyph}
        accessibilityLabel="More"
        appearance="outline"
        tone="neutral"
      />,
    );
    expect(Glyph.mock.calls[0]?.[0]).toMatchObject({ width: 16, height: 16 });
  });

  it('IconButton retains material opacity when disabled', () => {
    const { getByTestId } = renderWithTheme(
      <Button
        testID="btn"
        disabled
        leading={<View />}
        accessibilityLabel="More"
        appearance="outline"
        tone="neutral"
      />,
    );
    expect(resolvedStyle(getByTestId('btn').props.style).opacity).toBe(1);
  });

  it('LinkButton has no container: no height, no padding, a 4px gap', () => {
    const { getByTestId } = renderWithTheme(
      <Button testID="btn" href="https://example.com" appearance="plain" tone="accent">
        Learn more
      </Button>,
    );
    const style = resolvedStyle(getByTestId('btn').props.style);
    expect(style.height).toBeUndefined();
    expect(style.paddingHorizontal).toBe(0);
    expect(style.gap).toBe(4);
    expect(style.backgroundColor).toBe('transparent');
  });

  /** The button's content wrapper: the nearest ancestor of its label that stretches across it. */
  const contentOf = (label: { parent: unknown }) => {
    let node = label as { parent: unknown; props?: { style?: unknown } } | null;
    while (node && resolvedStyle(node.props?.style).alignSelf !== 'stretch') {
      node = node.parent as typeof node;
    }
    return resolvedStyle(node?.props?.style);
  };

  it("LinkButton's content is its label's height: it grows into no height the button lacks", () => {
    // Under React Native's classic Yoga a growing child of a button with no height of its own is
    // stretched to the height available to the button: a link in a column became thousands of
    // points tall on a native host.
    const { getByText } = renderWithTheme(
      <Button appearance="plain" linkTone="secondary">
        Use a different account
      </Button>,
    );
    expect(contentOf(getByText('Use a different account')).flexGrow).toBe(0);
  });

  it("a sized button's content still fills its height", () => {
    const { getByText } = renderWithTheme(<Button>Continue</Button>);
    expect(contentOf(getByText('Continue')).flexGrow).toBe(1);
  });

  it('a LinkButton given a height by its caller fills it', () => {
    const { getByText } = renderWithTheme(
      <Button appearance="plain" linkTone="primary" style={{ height: 40 }}>
        Learn more
      </Button>,
    );
    expect(contentOf(getByText('Learn more')).flexGrow).toBe(1);
  });

  it('LinkButton variant picks the link colour', () => {
    const theme = captureTheme();
    const { getByText } = renderWithTheme(
      <Button appearance="plain" tone="neutral">
        Docs
      </Button>,
    );
    expect(resolvedStyle(getByText('Docs').props.style).color).toBe(
      resolveButtonPalette('plain', theme, 'neutral').rest.foreground,
    );
  });

  it.each([
    ['xs', 20],
    ['sm', 24],
    ['md', 32],
    ['lg', 44],
  ] as const)('CloseButton %s is a %ipx disc', (size, box) => {
    const { getByTestId } = renderWithTheme(
      <Button
        appearance="outline"
        tone="neutral"
        iconOnly
        icon={DismissActionIcon}
        testID="close"
        size={({ '2xs': 18, xs: 20, sm: 24, md: 32, lg: 44 } as const)[size]}
        accessibilityLabel="Close"
      />,
    );
    const style = resolvedStyle(getByTestId('close').props.style);
    expect(style.width).toBe(box);
    expect(style.height).toBe(box);
    expect(style.borderRadius).toBe(BUTTON_RADIUS);
  });
});

describe('filled button material', () => {
  it.each(['accent', 'danger', 'success', 'warning', 'info'] as const)(
    'paints exactly one passive, opaque native fallback for %s',
    (tone) => {
      const screen = renderWithTheme(<Button tone={tone}>Save</Button>);
      const fill = resolveButtonPalette('solid', captureTheme(), tone).rest.background;
      const layers = hostNodes(screen.toJSON()).filter((node) => {
        const style = resolvedStyle(node.props.style);
        return style.backgroundColor === fill && style.pointerEvents === 'none';
      });
      expect(layers).toHaveLength(1);
      const material = layers[0]!;
      expect(material.props.accessible).toBe(false);
      expect(resolvedStyle(material.props.style).boxShadow).toBeUndefined();
      expect(resolvedStyle(material.props.style).experimental_backgroundImage).toBeUndefined();
      expect(screen.UNSAFE_queryAllByType(Stop)).toHaveLength(0);
    },
  );
});

describe('Button underline and the reading tone', () => {
  it('underline="rest" draws the underline with no pointer at all', () => {
    const { getByText } = renderWithTheme(
      <Button appearance="plain" linkTone="primary" underline="rest">
        Clear all
      </Button>,
    );
    expect(resolvedStyle(getByText('Clear all').props.style).textDecorationLine).toBe('underline');
  });

  it('underline="hover" and the link default draw NO underline at rest', () => {
    const { getByText, rerender } = renderWithTheme(
      <Button appearance="plain" linkTone="primary" underline="hover">
        Learn more
      </Button>,
    );
    expect(resolvedStyle(getByText('Learn more').props.style).textDecorationLine).toBeUndefined();
    rerender(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <Button appearance="plain" linkTone="primary">
          Learn more
        </Button>
      </BloomThemeProvider>,
    );
    expect(resolvedStyle(getByText('Learn more').props.style).textDecorationLine).toBeUndefined();
  });

  it('underline="hover" underlines once the pointer arrives', () => {
    const { getByTestId, getByText } = renderWithTheme(
      <Button appearance="plain" linkTone="primary" testID="btn" underline="hover">
        Learn more
      </Button>,
    );
    fireEvent(getByTestId('btn'), 'hoverIn');
    expect(resolvedStyle(getByText('Learn more').props.style).textDecorationLine).toBe('underline');
    fireEvent(getByTestId('btn'), 'hoverOut');
    expect(resolvedStyle(getByText('Learn more').props.style).textDecorationLine).toBeUndefined();
  });

  it('every other variant underlines nothing unless asked', () => {
    const { getByText } = renderWithTheme(
      <Button tone="accent" appearance="solid">
        Save
      </Button>,
    );
    expect(resolvedStyle(getByText('Save').props.style).textDecorationLine).toBeUndefined();
  });

  it('linkTone="text" is the READING colour, and the only tone whose hover changes it', () => {
    const theme = captureTheme();
    const palette = resolveLinkButtonPalette(theme, 'text');
    expect(palette.rest.foreground).toBe(theme.colors.text);
    expect(palette.hover.foreground).toBe(theme.colors.textSecondary);
    expect(palette.disabled.foreground).toBe(theme.colors.textTertiary);
    // The three tones that existed before keep a hover colour equal to rest,
    // which is why no fork ever painted `palette.hover.foreground` until now.
    for (const tone of ['primary', 'secondary'] as const) {
      const other = resolveLinkButtonPalette(theme, tone);
      expect(other.hover.foreground).toBe(other.rest.foreground);
    }
  });

  it('linkTone="text" takes the secondary colour under a pointer', () => {
    const theme = captureTheme();
    const { getByTestId, getByText } = renderWithTheme(
      <Button appearance="plain" testID="btn" linkTone="text" underline="rest">
        Show more
      </Button>,
    );
    expect(resolvedStyle(getByText('Show more').props.style).color).toBe(theme.colors.text);
    fireEvent(getByTestId('btn'), 'hoverIn');
    expect(resolvedStyle(getByText('Show more').props.style).color).toBe(
      theme.colors.textSecondary,
    );
  });

  it('textVariant replaces the ramp step the SIZE picked, and nothing else', () => {
    const { getByTestId, getByText } = renderWithTheme(
      <Button testID="btn" size="sm" textVariant="body-semibold">
        Back
      </Button>,
    );
    // The label's step is the caller's…
    const label = resolvedStyle(getByText('Back').props.style);
    expect(label.fontSize).toBe(TYPE_SCALE['body-semibold'].fontSize);
    expect(label.fontWeight).toBe(TYPE_SCALE['body-semibold'].fontWeight);
    expect(label.fontWeight).not.toBe(TYPE_SCALE[BUTTON_GEOMETRY.small.type].fontWeight);
    // …while the BOX is still the size's.
    expect(resolvedStyle(getByTestId('btn').props.style).height).toBe(BUTTON_GEOMETRY.small.height);
  });

  it('numberOfLines reaches the label', () => {
    const { getByText } = renderWithTheme(
      <Button appearance="plain" linkTone="primary" numberOfLines={1}>
        A label far longer than its button
      </Button>,
    );
    expect(getByText('A label far longer than its button').props.numberOfLines).toBe(1);
  });

  it('accessibilityRole overrides the role, for a link with no href', () => {
    const { getByTestId } = renderWithTheme(
      <Button appearance="plain" linkTone="primary" testID="btn" accessibilityRole="link">
        128 reviews
      </Button>,
    );
    expect(getByTestId('btn').props.accessibilityRole).toBe('link');
  });
});

describe('native text hosts for composed button children', () => {
  it.each([false, true])('wraps primitives mixed with layout, including square=%s', (iconOnly) => {
    const { getByText, getByTestId } = renderWithTheme(
      <Button iconOnly={iconOnly} accessibilityLabel="Save changes">
        Save
        <View testID="badge" />
        <>
          {3}
          <View testID="nested" />
        </>
      </Button>,
    );
    expect(getByText('Save')).toBeTruthy();
    expect(getByText('3')).toBeTruthy();
    expect(getByTestId('badge').type).toBe('View');
    expect(getByTestId('nested').type).toBe('View');
  });
});

it.each([false, true])(
  'keeps adjacent primitive label parts in one Text host with square=%s',
  (iconOnly) => {
    const { getByText, getByTestId } = renderWithTheme(
      <Button iconOnly={iconOnly} accessibilityLabel="Save three changes">
        {[
          'Save',
          ' ',
          <React.Fragment key="count">{3}</React.Fragment>,
          <View key="badge" testID="run-badge" />,
        ]}
      </Button>,
    );
    expect(getByText('Save 3')).toBeTruthy();
    expect(getByTestId('run-badge').type).toBe('View');
  },
);

it.each([false, true])(
  'retains native child state through loading with iconOnly=%s',
  (iconOnly) => {
    let mounts = 0;
    let increment: () => void = () => {};
    function Counter() {
      const [count, setCount] = React.useState(0);
      React.useEffect(() => {
        mounts += 1;
      }, []);
      increment = () => setCount((n) => n + 1);
      return <Text testID="counter">{count}</Text>;
    }
    const tree = (loading: boolean) => (
      <BloomThemeProvider mode="light" colorPreset="teal">
        <Button loading={loading} iconOnly={iconOnly} accessibilityLabel="Save">
          <Counter />
        </Button>
      </BloomThemeProvider>
    );
    const result = render(tree(false));
    act(() => increment());
    result.rerender(tree(true));
    expect(result.getByTestId('counter', { includeHiddenElements: true }).props.children).toBe(1);
    act(() => increment());
    result.rerender(tree(false));
    expect(result.getByTestId('counter').props.children).toBe(2);
    expect(mounts).toBe(1);
  },
);

it('forwards native focus and hover events while retaining its interaction palette', () => {
  const focus = jest.fn(),
    blur = jest.fn(),
    enter = jest.fn(),
    leave = jest.fn();
  const api = renderWithTheme(
    <Button
      testID="events"
      material="flat"
      onFocus={focus}
      onBlur={blur}
      onHoverIn={enter}
      onHoverOut={leave}
      onKeyDown={() => {}}
      onKeyUp={() => {}}
    >
      Preview
    </Button>,
  );
  const host = api.getByTestId('events');
  expect(host.props.onKeyDown).toBeUndefined();
  expect(host.props.onKeyUp).toBeUndefined();
  const event = { nativeEvent: { target: 1 } };
  fireEvent(host, 'focus', event);
  fireEvent(host, 'blur', event);
  expect(focus).toHaveBeenCalledWith(event);
  expect(blur).toHaveBeenCalledWith(event);
  const before = JSON.stringify(host.props.style);
  fireEvent(host, 'hoverIn', event);
  expect(enter).toHaveBeenCalledWith(event);
  expect(JSON.stringify(host.props.style)).not.toBe(before);
  fireEvent(host, 'hoverOut', event);
  expect(leave).toHaveBeenCalledWith(event);
  expect(JSON.stringify(host.props.style)).toBe(before);
});
