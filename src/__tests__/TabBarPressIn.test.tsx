import type React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';

import { BloomThemeProvider } from '../theme/BloomThemeProvider';
import { TabBar, TabBarButton } from '../tab-bar';
import { MAX_EXPANDED_ITEM_WIDTH } from '../tab-bar/shared';
import type { TabBarItem } from '../tab-bar/types';

/**
 * `onIndexPressIn`: a tab's press-in, the hint a destination's `prepare` hangs
 * on. It must be strictly additive: a bar given no handler builds the very
 * gestures it built before, and a press-in never selects.
 *
 * As in `TabBarLongPress.test.tsx`, a RECORDING gesture-handler mock keeps the
 * worklets the bar registers so they can be run directly. It proves what the
 * bar composes and what each worklet reports, not gesture-handler's own
 * arbitration on a device.
 */

interface MockGestureEvent {
  x: number;
}

interface MockGesture {
  kind: string;
  begin?: (event: MockGestureEvent) => void;
  end?: (event: MockGestureEvent, success: boolean) => void;
  members: MockGesture[];
  activeOffsetX: () => MockGesture;
  failOffsetY: () => MockGesture;
  maxDistance: () => MockGesture;
  maxDuration: () => MockGesture;
  minDuration: () => MockGesture;
  onBegin: (worklet: (event: MockGestureEvent) => void) => MockGesture;
  onStart: () => MockGesture;
  onUpdate: () => MockGesture;
  onEnd: (worklet: (event: MockGestureEvent, success: boolean) => void) => MockGesture;
  onFinalize: () => MockGesture;
}

const mockGestures: MockGesture[] = [];

jest.mock('react-native-gesture-handler', () => {
  const build = (kind: string): MockGesture => {
    const gesture: MockGesture = {
      kind,
      members: [],
      activeOffsetX: () => gesture,
      failOffsetY: () => gesture,
      maxDistance: () => gesture,
      maxDuration: () => gesture,
      minDuration: () => gesture,
      onBegin: (worklet) => {
        gesture.begin = worklet;
        return gesture;
      },
      onStart: () => gesture,
      onUpdate: () => gesture,
      onEnd: (worklet) => {
        gesture.end = worklet;
        return gesture;
      },
      onFinalize: () => gesture,
    };
    mockGestures.push(gesture);
    return gesture;
  };
  return {
    Gesture: {
      Pan: () => build('Pan'),
      Tap: () => build('Tap'),
      LongPress: () => build('LongPress'),
      Race: (...members: MockGesture[]) => {
        const race = build('Race');
        race.members.push(...members);
        return race;
      },
    },
    GestureDetector: ({ children }: { children: React.ReactNode }) => children,
    GestureHandlerRootView: ({ children }: { children: React.ReactNode }) => children,
  };
});

const ITEMS: TabBarItem[] = [
  { name: 'home', label: 'Home', icon: null },
  { name: 'search', label: 'Search', icon: null },
  { name: 'you', label: 'You', icon: null },
];
const NEAR_LEFT_EDGE = 8;
const WINDOW_CENTER = (ITEMS.length * MAX_EXPANDED_ITEM_WIDTH) / 2;
const NEAR_RIGHT_EDGE = ITEMS.length * MAX_EXPANDED_ITEM_WIDTH - 4;

function renderBar(props: {
  onIndexChange?: (index: number) => void;
  onIndexPressIn?: (index: number) => void;
  scrollable?: boolean;
}) {
  const utils = render(
    <BloomThemeProvider mode="light" colorPreset="teal">
      <TabBar activeIndex={0} {...props}>
        {ITEMS.map((item, index) => (
          <TabBarButton key={item.name} item={item} index={index} />
        ))}
      </TabBar>
    </BloomThemeProvider>,
  );
  const host = utils.UNSAFE_root.findAll(
    (node) => typeof node.type === 'string' && typeof node.props.onLayout === 'function',
  )[0];
  if (host)
    fireEvent(host, 'layout', { nativeEvent: { layout: { width: 375, height: 58, x: 0, y: 0 } } });
  return utils;
}

function tap(): MockGesture {
  const races = mockGestures.filter((gesture) => gesture.kind === 'Race');
  const found = races[races.length - 1]?.members.find((gesture) => gesture.kind === 'Tap');
  if (!found) throw new Error("No Tap gesture in the bar's race");
  return found;
}

describe('TabBar press-in', () => {
  beforeEach(() => {
    mockGestures.length = 0;
  });

  it('registers no touch-down worklet when no handler is given', () => {
    renderBar({ onIndexChange: jest.fn() });
    expect(tap().begin).toBeUndefined();
    expect(typeof tap().end).toBe('function');
  });

  it('reports the tab under the finger on touch-down, the one a tap there selects', () => {
    const onIndexChange = jest.fn();
    const onIndexPressIn = jest.fn();
    renderBar({ onIndexChange, onIndexPressIn });
    for (const x of [NEAR_LEFT_EDGE, WINDOW_CENTER, NEAR_RIGHT_EDGE]) {
      act(() => tap().begin?.({ x }));
      act(() => tap().end?.({ x }, true));
    }
    expect(onIndexPressIn.mock.calls).toEqual([[0], [1], [2]]);
    expect(onIndexPressIn.mock.calls).toEqual(onIndexChange.mock.calls);
  });

  it('never selects: a touch-down the tap then fails selects nothing', () => {
    const onIndexChange = jest.fn();
    const onIndexPressIn = jest.fn();
    renderBar({ onIndexChange, onIndexPressIn });
    act(() => tap().begin?.({ x: NEAR_RIGHT_EDGE }));
    act(() => tap().end?.({ x: NEAR_RIGHT_EDGE }, false));
    expect(onIndexPressIn).toHaveBeenCalledWith(2);
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('on a scrollable bar, which has no gesture, comes from the button once', () => {
    const onIndexChange = jest.fn();
    const onIndexPressIn = jest.fn();
    const view = renderBar({ onIndexChange, onIndexPressIn, scrollable: true });
    expect(mockGestures.filter((gesture) => gesture.kind === 'Race')).toHaveLength(0);
    const tabs = view.UNSAFE_root.findAll(
      (node) =>
        node.props.accessibilityRole === 'tab' && typeof node.props.onPressIn === 'function',
    );
    const you = tabs.find((node) => node.props.accessibilityLabel === 'You');
    if (!you) throw new Error('no You tab');
    fireEvent(you, 'pressIn');
    expect(onIndexPressIn.mock.calls).toEqual([[2]]);
    expect(onIndexChange).not.toHaveBeenCalled();
  });

  it('leaves a gesture bar’s buttons without a press-in, so a touch is reported once', () => {
    const onIndexPressIn = jest.fn();
    const view = renderBar({ onIndexPressIn });
    const armed = view.UNSAFE_root.findAll(
      (node) =>
        node.props.accessibilityRole === 'tab' && typeof node.props.onPressIn === 'function',
    );
    expect(armed).toHaveLength(0);
    expect(typeof tap().begin).toBe('function');
  });
});
