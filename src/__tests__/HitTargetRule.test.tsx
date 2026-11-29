/**
 * One hit-area rule for every control (`styles/hit-target`, `docs/control-sizing.mdx`): under a finger a
 * target reaches 44 (48 on Android) however small the control is drawn; under a pointer the control is
 * its own target, never below 24 (WCAG 2.5.8); in a track the gap between two controls goes half to each,
 * so their targets meet. Before, each family had its own rule: Button's tables reached 44, Checkbox took
 * at least 8 all round, Switch a fixed 8 and SegmentedControl's segments none at all.
 */
import { render } from '@testing-library/react-native';
import { Platform, Pressable, StyleSheet } from 'react-native';

import { Button } from '../button';
import { Checkbox } from '../checkbox';
import {
  SegmentedControl,
  SegmentedControlItem,
  SegmentedControlItemText,
} from '../segmented-control';
import { Switch } from '../switch';
import {
  ANDROID_TOUCH_TARGET,
  POINTER_TARGET_FLOOR,
  TOUCH_TARGET,
  controlHitInsets,
  controlTarget,
} from '../styles/hit-target';
import { BloomThemeProvider } from '../theme/BloomThemeProvider';

jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  ...jest.requireActual('../../__mocks__/react-native-reanimated'),
  ReduceMotion: { System: 'system', Always: 'always', Never: 'never' },
}));

describe('controlHitInsets', () => {
  it('reaches 44 under a finger, 48 on Android and 24 under a pointer', () => {
    expect(controlTarget({ touch: true, os: 'ios' })).toBe(TOUCH_TARGET);
    expect(controlTarget({ touch: true, os: 'android' })).toBe(ANDROID_TOUCH_TARGET);
    expect(controlTarget({ touch: false, os: 'ios' })).toBe(POINTER_TARGET_FLOOR);
    expect(controlTarget({ touch: false, os: 'web' })).toBe(POINTER_TARGET_FLOOR);
    expect(controlHitInsets({ height: 36 }, { touch: true, os: 'ios' })).toEqual({
      top: 4,
      bottom: 4,
      left: 4,
      right: 4,
    });
    expect(controlHitInsets({ height: 36 }, { touch: true, os: 'android' }).top).toBe(6);
    // A pointer: a 36 control is its own target; a 16 box reaches 24.
    expect(controlHitInsets({ height: 36 }, { touch: false, os: 'web' })).toEqual({
      top: 0,
      bottom: 0,
      left: 0,
      right: 0,
    });
    expect(controlHitInsets({ width: 16, height: 16 }, { touch: false, os: 'web' }).left).toBe(4);
  });

  it('gives a row control vertical slack only, and a gap half to each neighbour', () => {
    expect(
      controlHitInsets({ height: 32 }, { touch: true, os: 'ios' }, { axes: 'vertical' }),
    ).toEqual({ top: 6, bottom: 6, left: 0, right: 0 });
    // In a track: the 2px gap splits, so neighbours meet and never overlap, on either input.
    for (const touch of [true, false]) {
      const insets = controlHitInsets({ height: 28 }, { touch, os: 'ios' }, { gap: 2, padding: 4 });
      expect(insets.left).toBe(1);
      expect(insets.right).toBe(1);
    }
    // Under a pointer the track's padding joins the segment, so its edge has no dead band.
    expect(
      controlHitInsets({ height: 28 }, { touch: false, os: 'web' }, { gap: 2, padding: 4 }).top,
    ).toBe(4);
  });
});

describe('every control follows it (native, under a finger)', () => {
  const slopOf = (screen: ReturnType<typeof render>, testID: string) => {
    const pressable = screen.UNSAFE_getAllByType(Pressable).find((node) => {
      let current: typeof node | null = node;
      while (current) {
        if (current.props.testID === testID) return true;
        current = current.parent;
      }
      return false;
    });
    return pressable?.props.hitSlop;
  };
  const target = Platform.OS === 'android' ? ANDROID_TOUCH_TARGET : TOUCH_TARGET;

  it('Button, Switch, Checkbox and a segment reach the touch target', () => {
    const screen = render(
      <BloomThemeProvider mode="light">
        <Button testID="button">Save</Button>
        <Switch accessibilityLabel="Wi-Fi" testID="switch" />
        <Checkbox accessibilityLabel="Agree" testID="checkbox" />
        <SegmentedControl label="View" type="radio" value="a" onValueChange={() => {}}>
          <SegmentedControlItem value="a" testID="segment">
            <SegmentedControlItemText>A</SegmentedControlItemText>
          </SegmentedControlItem>
          <SegmentedControlItem value="b">
            <SegmentedControlItemText>B</SegmentedControlItemText>
          </SegmentedControlItem>
        </SegmentedControl>
      </BloomThemeProvider>,
    );
    const heightOf = (testID: string) =>
      StyleSheet.flatten(screen.getByTestId(testID).props.style)?.height;
    // Button md: 36 + 4 + 4.
    const button = slopOf(screen, 'button');
    expect(36 + button.top + button.bottom).toBeGreaterThanOrEqual(target);
    expect(button.left).toBe(0);
    // Switch md: the 26 track reaches the target vertically.
    const toggle = slopOf(screen, 'switch');
    expect(26 + toggle.top + toggle.bottom).toBeGreaterThanOrEqual(target);
    // Checkbox md box (16 or more) reaches the target all round.
    const check = slopOf(screen, 'checkbox');
    expect(check.top).toBeGreaterThanOrEqual(Math.ceil((target - 20) / 2));
    expect(check.left).toBe(check.top);
    // A segment: its height reaches the target, and only half the 2px gap joins it at the sides.
    const segment = slopOf(screen, 'segment');
    const segmentHeight = heightOf('segment');
    expect(segmentHeight + segment.top + segment.bottom).toBeGreaterThanOrEqual(target);
    expect(segment.left).toBe(1);
    expect(segment.right).toBe(1);
  });
});
