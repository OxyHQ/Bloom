import { setMotionValue, useMotionValue, type MotionValue } from '../motion/motion-value';
import * as Motion from '../motion/motion-value';
import * as Preferences from '../hooks/use-prefers-reduced-motion';
import React from 'react';
import { hairlineOn, surfaceFillOn } from '../styles/surface-levels';
import type { ReactTestInstance } from 'react-test-renderer';
import { act, fireEvent, render } from '@testing-library/react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { Tabs, TabsTrigger } from '../tabs';
import { resolveTabsPaint, type TabsDragController } from '../tabs/Tabs';
import { RiAddLine } from '../icons/remix/RiAddLine';
import { TYPE_SCALE } from '../typography/scale';
import type { Theme } from '../theme/types';
import { pressHost } from './support/press-host';

function renderWithTheme(ui: React.ReactElement) {
  return render(
    <BloomThemeProvider mode="light" colorPreset="teal">
      {ui}
    </BloomThemeProvider>,
  );
}

// Flatten a (possibly nested / conditional) RN style prop into one object.
function flattenStyle(style: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  const visit = (s: unknown): void => {
    if (Array.isArray(s)) s.forEach(visit);
    else if (s && typeof s === 'object') Object.assign(out, s);
  };
  visit(style);
  return out;
}

// Walk up from a label's Text node to the trigger Pressable (role="tab").
function triggerFor(node: ReactTestInstance): ReactTestInstance {
  let current: ReactTestInstance | null = node;
  while (current && current.props?.accessibilityRole !== 'tab') {
    current = current.parent;
  }
  if (!current) throw new Error('No trigger ancestor with role "tab" found');
  return current;
}

/**
 * The selected state as it actually reaches a platform.
 *
 * `aria-selected` rather than `accessibilityState.selected` because
 * react-native-web's `createDOMProps` reads only the former (the latter appears
 * nowhere in it), while React Native's `Pressable` folds `aria-selected` back
 * into `accessibilityState` — so this is the ONE spelling both platforms honour.
 */
function selectedState(node: ReactTestInstance): unknown {
  return node.props['aria-selected'];
}

function Bar({
  value,
  onValueChange = () => {},
  ...props
}: {
  value: string;
  onValueChange?: (v: string) => void;
} & Partial<React.ComponentProps<typeof Tabs>>) {
  return (
    <Tabs value={value} onValueChange={onValueChange} testID="tabs" {...props}>
      <TabsTrigger value="a" label="First" />
      <TabsTrigger value="b" label="Second" />
    </Tabs>
  );
}

describe('Tabs', () => {
  it('keeps icon-only tab names and native selection, while ordinary labels stay visible', () => {
    const onValueChange = jest.fn();
    const screen = renderWithTheme(
      <Tabs value="a" onValueChange={onValueChange}>
        <TabsTrigger value="a" label="First" iconOnly leadingIcon={RiAddLine} testID="icon-tab" />
        <TabsTrigger value="b" label="Second" />
        <TabsTrigger value="c" label="No icon" iconOnly />
      </Tabs>,
    );
    expect(screen.queryByText('First')).toBeNull();
    expect(screen.getByText('Second')).toBeTruthy();
    expect(screen.getByText('No icon')).toBeTruthy();
    const tab = screen.getByTestId('icon-tab');
    expect(tab.props.accessibilityLabel).toBe('First');
    expect(tab.props.accessibilityRole).toBe('tab');
    expect(tab.props['aria-selected']).toBe(true);
    pressHost(tab);
    expect(onValueChange).toHaveBeenCalledWith('a');
  });

  it('reveals an already-measured selection when its viewport arrives or narrows', () => {
    const scrollTo = jest.fn();
    const { getByText, getByTestId } = render(
      <BloomThemeProvider mode="light" colorPreset="teal">
        <Bar value="b" />
      </BloomThemeProvider>,
      {
        createNodeMock: (element) =>
          typeof element.props === 'object' &&
          element.props !== null &&
          'horizontal' in element.props &&
          element.props.horizontal
            ? { scrollTo }
            : null,
      },
    );
    let trigger: ReactTestInstance | null = triggerFor(getByText('Second'));
    while (trigger && !trigger.props.onLayout) trigger = trigger.parent;
    if (!trigger) throw new Error('Selected trigger has no layout host');
    // RNW can deliver child geometry before the ScrollView's ResizeObserver.
    fireEvent(trigger, 'layout', { nativeEvent: { layout: { x: 600, width: 100 } } });
    expect(scrollTo).not.toHaveBeenCalled();
    fireEvent(getByTestId('tabs'), 'layout', { nativeEvent: { layout: { width: 300 } } });
    expect(scrollTo).toHaveBeenLastCalledWith({ x: 500, animated: false });
    // The trigger did not move; only the viewport changed on a device resize.
    fireEvent(getByTestId('tabs'), 'layout', { nativeEvent: { layout: { width: 200 } } });
    expect(scrollTo).toHaveBeenLastCalledWith({ x: 550, animated: false });
  });

  it('cues an overflowing strip with edge fades and start-aligns its triggers', () => {
    const { getByTestId, queryByTestId } = renderWithTheme(<Bar value="a" />);
    const strip = getByTestId('tabs');
    expect(flattenStyle(strip.props.contentContainerStyle).justifyContent).toBe('flex-start');
    expect(queryByTestId('tabs-fade-end')).toBeNull();
    act(() => {
      fireEvent(strip, 'layout', { nativeEvent: { layout: { width: 300 } } });
      strip.props.onContentSizeChange(900, 40);
    });
    expect(queryByTestId('tabs-fade-end')).not.toBeNull();
    expect(queryByTestId('tabs-fade-start')).toBeNull();
    act(() => {
      fireEvent.scroll(strip, {
        nativeEvent: {
          contentOffset: { x: 120, y: 0 },
          layoutMeasurement: { width: 300, height: 40 },
          contentSize: { width: 900, height: 40 },
        },
      });
    });
    expect(queryByTestId('tabs-fade-start')).not.toBeNull();
  });

  it('renders trigger labels', () => {
    const { getByText } = renderWithTheme(<Bar value="a" />);
    expect(getByText('First')).toBeTruthy();
    expect(getByText('Second')).toBeTruthy();
  });

  it('calls onValueChange when a trigger is pressed', () => {
    const onValueChange = jest.fn();
    const { getByText } = renderWithTheme(<Bar value="a" onValueChange={onValueChange} />);
    fireEvent.press(getByText('Second'));
    expect(onValueChange).toHaveBeenCalledWith('b');
  });

  it('renders exactly one shared underline indicator, not per-trigger borders', () => {
    const { getByTestId, getByText } = renderWithTheme(<Bar value="a" />);
    // One shared indicator element...
    expect(flattenStyle(getByTestId('tabs-indicator').props.style)).toMatchObject({
      height: 3,
      overflow: 'hidden',
      borderTopRightRadius: 3,
    });
    expect(flattenStyle(getByTestId('tabs-indicator-start').props.style)).toMatchObject({
      borderTopLeftRadius: 3,
    });
    // ...and no trigger draws the old static active bottom border.
    for (const label of ['First', 'Second']) {
      const trigger = triggerFor(getByText(label));
      expect(flattenStyle(trigger.props.style).borderBottomWidth).toBeUndefined();
    }
  });

  it("draws the pill variants' indicator as a full-height pill thumb, not an underline", () => {
    for (const variant of ['pill', 'filled'] as const) {
      const { getByTestId, unmount } = renderWithTheme(<Bar value="a" variant={variant} />);
      const thumb = flattenStyle(getByTestId('tabs-indicator').props.style);
      expect(thumb.top).toBe(0);
      expect(thumb.bottom).toBe(0);
      expect(thumb.height).toBeUndefined();
      expect(thumb.borderRadius).toBe(9999);
      unmount();
    }
  });

  it('stretches each trigger to equal width when fullWidth is set', () => {
    const { getByText } = renderWithTheme(<Bar value="a" fullWidth />);
    for (const label of ['First', 'Second']) {
      expect(flattenStyle(triggerFor(getByText(label)).props.style).flex).toBe(1);
    }
  });

  it('keeps triggers content-sized (no flex) by default', () => {
    const { getByText } = renderWithTheme(<Bar value="a" />);
    for (const label of ['First', 'Second']) {
      expect(flattenStyle(triggerFor(getByText(label)).props.style).flex).toBeUndefined();
    }
  });

  /**
   * A tab strip that does not say WHICH tab is current is unusable with a
   * screen reader, and the failure is invisible to everyone else: the underline
   * is drawn, so the strip looks correct while announcing nothing.
   *
   * The assertion is on `aria-selected` specifically. Setting only
   * `accessibilityState={{selected}}` — which reads like the React Native
   * answer and is what this component shipped — produces no `aria-selected` on
   * web at all, because react-native-web stopped consulting
   * `accessibilityState` and now maps `aria-*` props directly.
   */
  it('marks the active trigger as selected for accessibility', () => {
    const { getByText } = renderWithTheme(<Bar value="b" />);
    expect(selectedState(triggerFor(getByText('First')))).toBe(false);
    expect(selectedState(triggerFor(getByText('Second')))).toBe(true);
  });

  it('leaves the disabled state to the disabled prop, which both platforms map', () => {
    // Neither Pressable needs telling twice: React Native's folds a non-null
    // `disabled` into `accessibilityState`, react-native-web's emits
    // `aria-disabled` from it. A second copy on the trigger could only ever
    // disagree with this one.
    const { getByText } = renderWithTheme(
      <Tabs value="a" onValueChange={() => {}} testID="tabs">
        <TabsTrigger value="a" label="First" />
        <TabsTrigger value="b" label="Second" disabled />
      </Tabs>,
    );
    expect(triggerFor(getByText('Second')).props.disabled).toBe(true);
    expect(triggerFor(getByText('First')).props.disabled).toBe(false);
  });

  /**
   * The shape a real consumer outside this repo ships, spelled out so a later
   * refactor of the controlled path cannot break it silently. Peable's wallet
   * screen (`packages/frontend/app/(tabs)/index.tsx`) renders exactly this: a
   * controlled `value` + `onValueChange`, `variant="underline"`, a `style`
   * override zeroing the bottom border, and label-only triggers.
   *
   * A Bloom bump reaches it, and it has no test of its own here — so this is
   * the only thing standing between that screen and a silent regression.
   */
  it('supports the controlled call shape a published consumer uses', () => {
    const onValueChange = jest.fn();
    const { getByText, getByTestId } = renderWithTheme(
      <Tabs
        value="overview"
        onValueChange={onValueChange}
        variant="underline"
        style={{ borderBottomWidth: 0 }}
        testID="tabs"
      >
        <TabsTrigger value="overview" label="Overview" />
        <TabsTrigger value="activity" label="Activity" />
      </Tabs>,
    );

    expect(getByTestId('tabs-indicator')).toBeTruthy();
    expect(selectedState(triggerFor(getByText('Overview')))).toBe(true);
    fireEvent.press(getByText('Activity'));
    expect(onValueChange).toHaveBeenCalledWith('activity');
  });

  describe('focus-driven path (router adapter)', () => {
    it('takes selection from isFocused rather than the bar value', () => {
      // No `value` at all — the router owns the selection.
      const { getByText } = renderWithTheme(
        <Tabs testID="tabs">
          <TabsTrigger value="a" label="First" isFocused={false} />
          <TabsTrigger value="b" label="Second" isFocused />
        </Tabs>,
      );
      expect(selectedState(triggerFor(getByText('First')))).toBe(false);
      expect(selectedState(triggerFor(getByText('Second')))).toBe(true);
    });

    it('does NOT report a selection on press, because the caller navigates', () => {
      // Two writers on one underline is the bug this prevents: the router
      // moves it via `isFocused`, so the bar must not also move it on press.
      const onValueChange = jest.fn();
      const onPress = jest.fn();
      const { getByText } = renderWithTheme(
        <Tabs onValueChange={onValueChange} testID="tabs">
          <TabsTrigger value="a" label="First" isFocused />
          <TabsTrigger value="b" label="Second" isFocused={false} onPress={onPress} />
        </Tabs>,
      );
      // The trigger's OWN host node, via `pressHost`. Pressing the label `Text`
      // would walk up past the trigger to `<TabsTrigger onPress={…}>` in this
      // file's own JSX: `onPress` would report a call the component had no part
      // in, and `onValueChange` would be un-called for the trivial reason that
      // the press never reached the component — which is what this test's whole
      // point rests on NOT being the explanation.
      pressHost(triggerFor(getByText('Second')));
      expect(onPress).toHaveBeenCalled();
      expect(onValueChange).not.toHaveBeenCalled();
    });

    it('still reports a selection on press when isFocused is absent', () => {
      // The discriminator is `isFocused` being supplied AT ALL, not its value —
      // so a controlled bar keeps working exactly as before.
      const onValueChange = jest.fn();
      const { getByText } = renderWithTheme(<Bar value="a" onValueChange={onValueChange} />);
      fireEvent.press(getByText('Second'));
      expect(onValueChange).toHaveBeenCalledWith('b');
    });
  });

  describe('counts', () => {
    it('renders a count beside the label and folds it into the a11y label', () => {
      const { getByText, queryByText } = renderWithTheme(
        <Tabs value="a" onValueChange={() => {}} testID="tabs">
          <TabsTrigger value="a" label="First" count={3} />
          <TabsTrigger value="b" label="Second" count={0} />
        </Tabs>,
      );
      expect(getByText('3')).toBeTruthy();
      // A zero count renders nothing at all rather than a literal "0".
      expect(queryByText('0')).toBeNull();
      expect(triggerFor(getByText('First')).props.accessibilityLabel).toBe('First, 3');
      expect(triggerFor(getByText('Second')).props.accessibilityLabel).toBe('Second');
    });

    it('caps a large tally so it cannot stretch the tab', () => {
      const { getByText } = renderWithTheme(
        <Tabs value="a" onValueChange={() => {}} testID="tabs">
          <TabsTrigger value="a" label="First" count={100} />
          <TabsTrigger value="b" label="Second" count={99} />
        </Tabs>,
      );
      expect(getByText('99+')).toBeTruthy();
      expect(getByText('99')).toBeTruthy();
    });
  });

  /**
   * `hasSelection` — a strip that is rendered while NOTHING it lists is showing.
   *
   * Not hypothetical, and the reason it exists: a routed strip lives in the
   * LAYOUT, and a layout renders its non-tab children too. A profile's
   * `/followers` sits beside its tab routes under one layout, so on that route
   * every trigger reports `isFocused={false}` and, without this, the underline
   * stays parked on whichever tab was visited last — asserting a selection that
   * is not there.
   *
   * The assertion is on OPACITY rather than position on purpose: fading is the
   * whole response, and the underline must NOT travel to a sentinel, which
   * would drag it across every tab on the way out.
   */
  describe('no selection', () => {
    /**
     * Drive the strip and read the underline back.
     *
     * The re-render after each step is load-bearing, not ceremony: the
     * reanimated jest mock evaluates `useAnimatedStyle`'s mapper at RENDER time
     * (`useAnimatedStyle: (fn) => fn()`), so a shared value written from a
     * layout callback is not visible in the rendered style until something
     * renders again. Without it every assertion here reads the mount frame and
     * "no selection" and "selection" are indistinguishable.
     */
    function mount(props: Partial<React.ComponentProps<typeof Bar>> = {}) {
      const utils = renderWithTheme(<Bar value="a" {...props} />);
      const renderOnce = (next: Partial<React.ComponentProps<typeof Bar>>) =>
        utils.rerender(
          <BloomThemeProvider mode="light" colorPreset="teal">
            <Bar value="a" {...props} {...next} />
          </BloomThemeProvider>,
        );
      // Twice, for the same reason the mock forces a re-render at all: a prop
      // change is applied by an EFFECT, which runs after the render that
      // carried it, so the first pass still renders the previous value. The
      // second pass has identical props, so no effect re-runs and nothing is
      // written twice — it only re-evaluates the mapper.
      const render = (next: Partial<React.ComponentProps<typeof Bar>>) => {
        renderOnce(next);
        renderOnce(next);
      };
      return {
        ...utils,
        settle: () => render({}),
        update: render,
        measureFirstTrigger() {
          let node: ReactTestInstance | null = triggerFor(utils.getByText('First'));
          while (node && node.props?.onLayout === undefined) node = node.parent;
          if (!node) throw new Error('no onLayout ancestor found for the trigger');
          fireEvent(node, 'layout', { nativeEvent: { layout: { x: 0, width: 80 } } });
        },
        opacity: () => flattenStyle(utils.getByTestId('tabs-indicator').props.style).opacity,
      };
    }

    it('starts hidden so an unmeasured strip never flashes an underline at the origin', () => {
      expect(mount().opacity()).toBe(0);
    });

    it('shows the underline once the active trigger has been measured', () => {
      const bar = mount();
      bar.measureFirstTrigger();
      bar.settle();
      expect(bar.opacity()).toBe(1);
    });

    it('fades the underline out when hasSelection is false', () => {
      const bar = mount();
      bar.measureFirstTrigger();
      bar.settle();
      expect(bar.opacity()).toBe(1);

      bar.update({ hasSelection: false });
      expect(bar.opacity()).toBe(0);
    });
  });

  it('names the component when a trigger is rendered outside a Tabs', () => {
    // Without a provider the old code read a DEFAULT context and silently did
    // nothing — a strip that renders but never moves. Failing loudly is the
    // point; the message has to name the component to be actionable.
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderWithTheme(<TabsTrigger value="a" label="First" />)).toThrow(
      /TabsTrigger must be used within a Tabs/,
    );
    spy.mockRestore();
  });

  /**
   * A trigger set that CHANGES after the strip has already been laid out.
   *
   * This is the case `onLayout` alone cannot serve, and it is worth being
   * precise about why, because the component looks correct without it. On
   * react-native-web `onLayout` is one shared `ResizeObserver`
   * (`react-native-web/dist/modules/useElementLayout`), so it fires for a SIZE
   * change and never for a position-only move. Insert a tab and every trigger
   * after it slides right without one of them re-reporting; the underline stays
   * on the stale numbers, one tab to the left of the tab that is actually
   * showing. Measured on production `mention.org`, where a profile's lane tab
   * arrives from a separate query after first paint: `/@nate/boosts` underlined
   * "Likes".
   *
   * Every test below therefore reports layout for the changed triggers ONLY —
   * modelling exactly what the platform does — and asserts the underline anyway.
   * Reporting layout for all of them would hide the bug completely.
   */
  describe('a trigger set that changes after first layout', () => {
    interface Box {
      x: number;
      width: number;
    }

    /**
     * Which tab an element belongs to, or `undefined` if it is not a trigger.
     *
     * The element the strip measures is a trigger's animated wrapper, which is
     * anonymous; the tab it stands for is named by the Pressable inside it.
     */
    function tabLabelOf(element: unknown): string | undefined {
      // `createNodeMock` is handed a plain `{type, props}` pair rather than a
      // real element — `React.isValidElement` is false for it — so the outer
      // hop is narrowed by hand. The CHILD is a genuine element.
      if (typeof element !== 'object' || element === null || !('props' in element)) {
        return undefined;
      }
      const props = element.props;
      if (typeof props !== 'object' || props === null || !('children' in props)) {
        return undefined;
      }
      const child = props.children;
      if (
        !React.isValidElement<{ accessibilityRole?: string; accessibilityLabel?: string }>(child)
      ) {
        return undefined;
      }
      if (child.props.accessibilityRole !== 'tab') return undefined;
      return child.props.accessibilityLabel;
    }

    /**
     * Stand in for a host view.
     *
     * react-test-renderer hands `null` to every host ref unless a
     * `createNodeMock` is supplied, so without this a trigger has no node to
     * measure and the strip is back to trusting `onLayout` — which is the
     * behaviour under test, not a background detail. Geometry is read from a
     * live table so the test can move the tabs between renders, exactly as a
     * reflow would.
     */
    function nodeMockFor(geometry: Map<string, Box>) {
      return (element: React.ReactElement): unknown => {
        const label = tabLabelOf(element);
        if (label === undefined) return {};
        return {
          measure: (report: (x: number, y: number, width: number, height: number) => void) => {
            const box = geometry.get(label);
            if (box) report(box.x, 0, box.width, 40);
          },
        };
      };
    }

    function mountStrip(tabs: string[], focused: string, geometry: Map<string, Box>) {
      const dragRef = React.createRef<TabsDragController>();
      // The pager's finger travel, as `RouterTabs` hands it to the strip.
      const translation: { current: MotionValue | null } = { current: null };
      function Strip({ tabs: shown, focused: current }: { tabs: string[]; focused: string }) {
        const value = useMotionValue(0);
        translation.current = value;
        return (
          <Tabs testID="tabs" ref={dragRef} dragTranslation={value} hasSelection>
            {shown.map((tab) => (
              <TabsTrigger key={tab} value={tab} label={tab} isFocused={tab === current} />
            ))}
          </Tabs>
        );
      }
      const tree = (next: { tabs: string[]; focused: string }) => (
        <BloomThemeProvider mode="light" colorPreset="teal">
          <Strip tabs={next.tabs} focused={next.focused} />
        </BloomThemeProvider>
      );
      /** The finger at `x` from where it landed, as the pager's gesture writes it. */
      const dragTo = (x: number) => {
        if (translation.current) setMotionValue(translation.current, x);
      };
      const utils = render(tree({ tabs, focused }), {
        createNodeMock: nodeMockFor(geometry),
      });

      /** Fire the `onLayout` a trigger's own node would fire. */
      const reportLayout = (label: string) => {
        const box = geometry.get(label);
        if (!box) throw new Error(`no geometry for "${label}"`);
        let node: ReactTestInstance | null = triggerFor(utils.getByText(label));
        while (node && node.props?.onLayout === undefined) node = node.parent;
        if (!node) throw new Error(`no onLayout ancestor for "${label}"`);
        fireEvent(node, 'layout', { nativeEvent: { layout: box } });
      };

      /**
       * Let the measurement pass run and re-render so the mapper is evaluated
       * against the shared values it wrote — the reanimated mock computes
       * `useAnimatedStyle` at render time, so nothing written from a callback is
       * visible in the rendered style until something renders again.
       */
      const settle = async (next?: { tabs: string[]; focused: string }) => {
        await act(async () => {
          utils.rerender(tree(next ?? { tabs, focused }));
        });
        await act(async () => {
          utils.rerender(tree(next ?? { tabs, focused }));
        });
      };

      const indicator = () => {
        const clip = flattenStyle(utils.getByTestId('tabs-indicator').props.style);
        const fill = flattenStyle(utils.getByTestId('tabs-indicator-start').props.style);
        const x = (fill.transform as { translateX: number }[])[0]!.translateX;
        return { x, width: Number(clip.width) - x };
      };

      return { ...utils, dragRef, dragTo, reportLayout, settle, indicator };
    }

    it('follows the active tab when one is INSERTED before it', async () => {
      const geometry = new Map<string, Box>([
        ['posts', { x: 0, width: 80 }],
        ['likes', { x: 80, width: 80 }],
        ['boosts', { x: 160, width: 80 }],
      ]);
      const bar = mountStrip(['posts', 'likes', 'boosts'], 'boosts', geometry);
      for (const tab of ['posts', 'likes', 'boosts']) bar.reportLayout(tab);
      await bar.settle();
      expect(bar.indicator()).toEqual({ x: 170, width: 60 });

      // The lane tab lands, and everything after it slides right by its width.
      geometry.set('lane', { x: 0, width: 100 });
      geometry.set('posts', { x: 100, width: 80 });
      geometry.set('likes', { x: 180, width: 80 });
      geometry.set('boosts', { x: 260, width: 80 });
      await bar.settle({ tabs: ['lane', 'posts', 'likes', 'boosts'], focused: 'boosts' });
      // Only the NEW node is newly observed, so only it reports.
      bar.reportLayout('lane');
      await bar.settle({ tabs: ['lane', 'posts', 'likes', 'boosts'], focused: 'boosts' });

      expect(bar.indicator()).toEqual({ x: 270, width: 60 });
    });

    it('follows the active tab when one is REMOVED before it', async () => {
      const geometry = new Map<string, Box>([
        ['lane', { x: 0, width: 100 }],
        ['posts', { x: 100, width: 80 }],
        ['boosts', { x: 180, width: 80 }],
      ]);
      const bar = mountStrip(['lane', 'posts', 'boosts'], 'boosts', geometry);
      for (const tab of ['lane', 'posts', 'boosts']) bar.reportLayout(tab);
      await bar.settle();
      expect(bar.indicator()).toEqual({ x: 190, width: 60 });

      geometry.set('posts', { x: 0, width: 80 });
      geometry.set('boosts', { x: 80, width: 80 });
      // Nothing resized and the removed node is gone, so NOTHING reports here.
      await bar.settle({ tabs: ['posts', 'boosts'], focused: 'boosts' });

      expect(bar.indicator()).toEqual({ x: 90, width: 60 });
    });

    it('follows the active tab when the set is REORDERED', async () => {
      const geometry = new Map<string, Box>([
        ['posts', { x: 0, width: 80 }],
        ['likes', { x: 80, width: 80 }],
        ['lane', { x: 160, width: 100 }],
      ]);
      const bar = mountStrip(['posts', 'likes', 'lane'], 'lane', geometry);
      for (const tab of ['posts', 'likes', 'lane']) bar.reportLayout(tab);
      await bar.settle();
      expect(bar.indicator()).toEqual({ x: 170, width: 80 });

      // Same tabs, same sizes, new order — the case no size-change notification
      // can ever report, on either platform.
      geometry.set('lane', { x: 0, width: 100 });
      geometry.set('posts', { x: 100, width: 80 });
      geometry.set('likes', { x: 180, width: 80 });
      await bar.settle({ tabs: ['lane', 'posts', 'likes'], focused: 'lane' });

      expect(bar.indicator()).toEqual({ x: 10, width: 80 });
    });

    it('forgets a removed tab, so a swipe cannot commit to one that is gone', async () => {
      const geometry = new Map<string, Box>([
        ['posts', { x: 0, width: 80 }],
        ['likes', { x: 80, width: 80 }],
        ['lane', { x: 160, width: 100 }],
      ]);
      const bar = mountStrip(['posts', 'likes', 'lane'], 'likes', geometry);
      for (const tab of ['posts', 'likes', 'lane']) bar.reportLayout(tab);
      await bar.settle();
      // Dragging left reveals the tab to the RIGHT, so this commits `lane`.
      bar.dragRef.current?.begin();
      expect(bar.dragRef.current?.release(-1000)).toBe('lane');

      await bar.settle({ tabs: ['posts', 'likes'], focused: 'likes' });

      // `likes` is now last. A phantom `lane` left behind in the geometry would
      // still be found here, and releasing would navigate to a tab that is not
      // on screen.
      bar.dragRef.current?.begin();
      expect(bar.dragRef.current?.release(-1000)).toBeNull();
    });

    it('follows the pager’s finger toward the neighbour, then folds a commit or springs home', async () => {
      const geometry = new Map<string, Box>([
        ['posts', { x: 0, width: 80 }],
        ['likes', { x: 80, width: 100 }],
      ]);
      const bar = mountStrip(['posts', 'likes'], 'posts', geometry);
      for (const tab of ['posts', 'likes']) bar.reportLayout(tab);
      await bar.settle();
      expect(bar.indicator()).toEqual({ x: 10, width: 60 });

      // Halfway to `likes` (the finger goes left, the underline right).
      bar.dragRef.current?.begin();
      bar.dragTo(-40);
      await bar.settle();
      expect(bar.indicator()).toEqual({ x: 50, width: 70 });

      // Released short of the threshold: nothing commits and it springs home.
      expect(bar.dragRef.current?.release(-20)).toBeNull();
      await bar.settle();
      expect(bar.indicator()).toEqual({ x: 10, width: 60 });

      // Past it: `likes` commits and the underline stays where the finger left it.
      bar.dragRef.current?.begin();
      bar.dragTo(-60);
      expect(bar.dragRef.current?.release(-60)).toBe('likes');
      await bar.settle();
      expect(bar.indicator()).toEqual({ x: 70, width: 75 });
    });

    it('ignores a zero measurement, which means "not laid out" and not "empty"', async () => {
      const geometry = new Map<string, Box>([
        ['posts', { x: 0, width: 80 }],
        ['likes', { x: 80, width: 80 }],
      ]);
      const bar = mountStrip(['posts', 'likes'], 'likes', geometry);
      for (const tab of ['posts', 'likes']) bar.reportLayout(tab);
      await bar.settle();
      expect(bar.indicator()).toEqual({ x: 90, width: 60 });

      // What a `display: none` ancestor reports on web. A trigger always
      // carries horizontal padding, so it can never genuinely be zero-wide —
      // taking this at face value would collapse the underline and lose the
      // real geometry it has to come back to.
      geometry.set('posts', { x: 0, width: 0 });
      geometry.set('likes', { x: 0, width: 0 });
      bar.reportLayout('likes');
      await bar.settle();

      expect(bar.indicator()).toEqual({ x: 90, width: 60 });
    });

    describe('underline travel', () => {
      afterEach(() => {
        jest.restoreAllMocks();
      });

      function setup() {
        const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
        const reduced = jest.spyOn(Preferences, 'usePrefersReducedMotion').mockReturnValue(false);
        const animate = jest.spyOn(Motion, 'animateMotionValue');
        const geometry = new Map<string, Box>([
          ['All', { x: 0, width: 37 }],
          ['Media', { x: 41, width: 60 }],
          ['Stories', { x: 300, width: 120 }],
        ]);
        const tabs = [...geometry.keys()];
        const bar = mountStrip(tabs, 'All', geometry);
        for (const tab of tabs) bar.reportLayout(tab);
        const select = (focused: string) => bar.settle({ tabs, focused });
        // The native test host completes a timing immediately. Keep the actual
        // sampled curves and put the shared values back at a frame in flight.
        const edges = () =>
          animate.mock.calls.flatMap(([value, target, timing]) =>
            typeof timing === 'object' && 'curve' in timing
              ? [{ value, target, duration: timing.duration, samples: timing.curve.points }]
              : [],
          );
        const paint = (x: number, right: number) => {
          const [start, end] = edges().slice(-2);
          if (!start || !end) throw new Error('Expected a slide with both edge timings');
          setMotionValue(start.value, x);
          setMotionValue(end.value, right);
          animate.mockClear();
        };
        return { bar, geometry, tabs, select, edges, paint, now, reduced };
      }

      it('keeps both edges ordered when a label changes weight before the first paint', async () => {
        const { bar, geometry, select, edges, paint, now } = setup();
        await select('Media');
        const [left, right] = edges();
        if (!left || !right) throw new Error('Expected both edges to move');
        expect([left.target, right.target]).toEqual([51, 91]);
        paint(10, 27);
        now.mockReturnValue(1016);
        // The right edge already has the right endpoint. Restarting it with
        // a shorter duration would change its progress in Reanimated.
        geometry.set('Media', { x: 40, width: 61 });
        bar.reportLayout('Media');
        bar.reportLayout('Media');
        expect(edges()).toHaveLength(1);
        const [correction] = edges();
        if (!correction) throw new Error('Expected the start edge to move');
        expect(correction.target).toBe(50);
        expect(correction.duration).toBeCloseTo(left.duration - 16);
        expect(correction.samples).toEqual(left.samples);
        const widths = correction.samples.map(
          (progress, i) => 27 + (91 - 27) * Number(right.samples[i]) - (10 + (50 - 10) * progress),
        );
        expect(Math.min(...widths)).toBe(17);
        expect(Math.max(...widths)).toBeGreaterThan(41);
        expect(widths[widths.length - 1]).toBe(41);

        // A later reflow snaps, even within the old 400ms blanket timeout.
        now.mockReturnValue(1300);
        geometry.set('Media', { x: 60, width: 65 });
        await select('Media');
        expect(edges()).toHaveLength(1);
        expect(bar.indicator()).toEqual({ x: 70, width: 45 });
      });

      it('uses the live position when returning before or after passing the next tab', async () => {
        const { select, edges, paint, now } = setup();
        await select('Stories');
        const forward = edges().map((edge) => edge.samples);
        paint(10, 32);
        now.mockReturnValue(1016);
        await select('Media');
        expect(edges().map((edge) => edge.samples)).toEqual(forward);
        paint(30, 84);
        now.mockReturnValue(1060);
        await select('All');
        expect(edges().map((edge) => edge.samples)).toEqual(forward.reverse());
        expect(edges().map((edge) => edge.target)).toEqual([10, 27]);
      });

      it('slides to a new selection measured late, never from the origin on mount', async () => {
        const { bar, geometry, tabs, select, edges } = setup();
        tabs.push('New');
        await select('New');
        expect(edges()).toHaveLength(0);
        expect(bar.indicator()).toEqual({ x: 10, width: 17 });
        geometry.set('New', { x: 440, width: 64 });
        bar.reportLayout('New');
        expect(edges().map((edge) => edge.target)).toEqual([450, 494]);
      });

      it('lands immediately when reduced motion is enabled, even during a slide', async () => {
        const { bar, select, edges, paint, reduced } = setup();
        await select('Stories');
        paint(10, 37);
        reduced.mockReturnValue(true);
        await select('Stories');
        expect(bar.indicator()).toEqual({ x: 310, width: 100 });
        await select('Media');
        expect(bar.indicator()).toEqual({ x: 51, width: 40 });
        expect(edges()).toHaveLength(0);
      });
    });
  });
  /**
   * The tabs and the pill tab switcher, pinned at their
   * measured geometry and paint.
   */
  describe('tabs geometry and paint', () => {
    function labelStyle(getByText: (t: string) => ReactTestInstance, label: string) {
      return flattenStyle(getByText(label).props.style);
    }

    it('underline: px 10 / py 8 / gap 10 triggers, selected body-medium, idle body-regular', () => {
      const { getByText } = renderWithTheme(<Bar value="a" />);
      const trigger = flattenStyle(triggerFor(getByText('First')).props.style);
      expect(trigger).toMatchObject({
        paddingLeft: 10,
        paddingRight: 10,
        paddingTop: 8,
        paddingBottom: 8,
        gap: 10,
      });
      expect(labelStyle(getByText, 'First')).toMatchObject(TYPE_SCALE['body-medium']);
      expect(labelStyle(getByText, 'Second')).toMatchObject(TYPE_SCALE['body-regular']);
    });

    it('pill: px 8 / py 5 / gap 4 full-pill triggers with body-medium labels in both states', () => {
      const { getByText } = renderWithTheme(<Bar value="a" variant="pill" />);
      const trigger = flattenStyle(triggerFor(getByText('Second')).props.style);
      expect(trigger).toMatchObject({
        paddingLeft: 8,
        paddingRight: 8,
        paddingTop: 5,
        paddingBottom: 5,
        gap: 4,
        borderRadius: 9999,
      });
      expect(labelStyle(getByText, 'First')).toMatchObject(TYPE_SCALE['body-medium']);
      expect(labelStyle(getByText, 'Second')).toMatchObject(TYPE_SCALE['body-medium']);
    });

    it('lays the underline OVER the 1px baseline, and flush when a caller removes it', () => {
      const withBaseline = renderWithTheme(<Bar value="a" />);
      expect(flattenStyle(withBaseline.getByTestId('tabs-indicator').props.style).bottom).toBe(-1);
      withBaseline.unmount();
      const without = renderWithTheme(<Bar value="a" style={{ borderBottomWidth: 0 }} />);
      expect(flattenStyle(without.getByTestId('tabs-indicator').props.style).bottom === 0).toBe(
        true,
      );
    });

    it('has no press scale — a trigger carries no transform', () => {
      const { getByText } = renderWithTheme(<Bar value="a" variant="pill" />);
      let node: ReactTestInstance | null = triggerFor(getByText('First'));
      while (node) {
        expect(flattenStyle(node.props?.style).transform).toBeUndefined();
        if (node.props?.onLayout) break;
        node = node.parent;
      }
    });

    it('sizes and tints a leadingIcon component from the variant and selection', () => {
      const Icon = jest.fn((_props: { width?: number; height?: number; fill?: string }) => null);
      const underline = renderWithTheme(
        <Tabs value="a" onValueChange={() => {}}>
          <TabsTrigger value="a" label="First" leadingIcon={Icon} />
          <TabsTrigger value="b" label="Second" leadingIcon={Icon} />
        </Tabs>,
      );
      const sizes = Icon.mock.calls.map(([props]) => props.width);
      expect(new Set(sizes)).toEqual(new Set([16]));
      const fills = new Set(Icon.mock.calls.map(([props]) => props.fill));
      // Selected and idle paint differently.
      expect(fills.size).toBe(2);
      underline.unmount();

      Icon.mockClear();
      renderWithTheme(
        <Tabs variant="pill" value="a" onValueChange={() => {}}>
          <TabsTrigger value="a" label="First" leadingIcon={Icon} />
        </Tabs>,
      );
      expect(Icon.mock.calls[0]?.[0]).toMatchObject({ width: 20, height: 20 });
    });

    it('renders an idle pill hover layer, and none on the selected pill or the underline strip', () => {
      const pill = renderWithTheme(<Bar value="a" variant="pill" />);
      const layers = (label: string) =>
        triggerFor(pill.getByText(label)).findAll(
          (n) => typeof n.type === 'string' && flattenStyle(n.props.style).position === 'absolute',
        );
      expect(layers('First')).toHaveLength(0);
      expect(layers('Second').length).toBeGreaterThan(0);
      // Hidden at rest; a press borrows the hover paint on native.
      expect(flattenStyle(layers('Second')[0]!.props.style).opacity).toBe(0);
      pill.unmount();

      const underline = renderWithTheme(<Bar value="a" />);
      const none = triggerFor(underline.getByText('Second')).findAll(
        (n) => typeof n.type === 'string' && flattenStyle(n.props.style).position === 'absolute',
      );
      expect(none).toHaveLength(0);
    });

    describe('resolveTabsPaint', () => {
      function themeFor(isDark: boolean): Theme {
        let captured: Theme | undefined;
        const { useTheme } = jest.requireActual('../theme/use-theme') as {
          useTheme: () => Theme;
        };
        function Capture() {
          captured = useTheme();
          return null;
        }
        const { unmount } = render(
          <BloomThemeProvider mode={isDark ? 'dark' : 'light'} colorPreset="blue">
            <Capture />
          </BloomThemeProvider>,
        );
        unmount();
        if (!captured) throw new Error('theme not captured');
        return captured;
      }

      it.each([false, true])('maps tokens onto canonical roles (dark=%s)', (isDark) => {
        const theme = themeFor(isDark);
        const c = theme.colors;

        const underline = resolveTabsPaint(theme, 'underline');
        expect(underline.underline).toBe(c.primary);
        expect(underline.selectedLabel).toBe(c.primarySubtleForeground);
        expect(underline.idleLabel).toBe(theme.colors.text);
        // The rail is a STEP off the strip's surface, not a ramp stop. As
        // `neutral-800` it was the exact fill a menu-surface panel paints, so a
        // strip inside one had no rail (ΔE 0). Default surface is the page.
        expect(underline.separator).toBe(hairlineOn(theme, theme.colors.background));
        expect(resolveTabsPaint(theme, 'underline', '#123456').separator).not.toBe(
          underline.separator,
        );
        expect(underline.countSelectedForeground).toBe(c.primarySubtleForeground);
        expect(underline.countIdleBackground).toBe(c.backgroundTertiary);
        if (!isDark) expect(underline.countSelectedBackground).toBe(c.primarySubtle);

        const pill = resolveTabsPaint(theme, 'pill');
        expect(pill.selectedLabel).toBe(c.primarySubtleForeground);
        expect(pill.idleLabel).toBe(c.textSecondary);
        expect(pill.hover).toBe(
          surfaceFillOn(theme, surfaceFillOn(theme, theme.colors.background)),
        );
        if (!isDark) expect(pill.thumb).toBe(c.primarySubtle);

        const filled = resolveTabsPaint(theme, 'filled');
        expect(filled.thumb).toBe(surfaceFillOn(theme, theme.colors.background));
        expect(filled.selectedLabel).toBe(theme.colors.text);
      });
    });
  });
});

it('keeps the native horizontal viewport intrinsic while retaining caller strip geometry', () => {
  const tree = renderWithTheme(
    <Tabs
      testID="intrinsic-tabs"
      value="a"
      variant="underline"
      style={{ height: 38, paddingLeft: 12, borderBottomWidth: 2 }}
    >
      <TabsTrigger value="a" label="First" />
      <TabsTrigger value="b" label="Second" />
    </Tabs>,
  );
  const viewport = tree.getByTestId('intrinsic-tabs');
  expect(viewport.props.horizontal).toBe(true);
  expect(flattenStyle(viewport.props.style)).toMatchObject({ flexGrow: 0, flexShrink: 0 });
  expect(flattenStyle(viewport.props.contentContainerStyle)).toMatchObject({
    height: 38,
    paddingLeft: 12,
    borderBottomWidth: 2,
    flexGrow: 1,
  });
});
