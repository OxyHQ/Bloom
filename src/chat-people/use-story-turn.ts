import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import {
  cancelAnimation,
  Easing,
  runOnJS,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { useStableCallback } from '../motion/gestures';
import { STORY_SLOP, storyRelease, type StoryDirection } from './story-stage';

interface TurnOptions {
  groupId: string;
  width: number;
  height: number;
  hasNext: boolean;
  hasPrevious: boolean;
  onTurn: (direction: StoryDirection) => void;
  close: () => void;
  reduced: boolean;
  rtl: boolean;
}

const IDLE = 0;
const HORIZONTAL = 1;
const VERTICAL = 2;
const SETTLING = 3;
const TRACKING = 4;

/** A turn is a two-phase operation. Only a completed turn changes the group's
 * identity. A pause during a preview never marks its content as seen. */
export function useStoryTurn({
  groupId,
  width,
  height,
  hasNext,
  hasPrevious,
  close,
  onTurn,
  reduced,
  rtl,
}: TurnOptions) {
  const value = useSharedValue(0);
  const down = useSharedValue(0);
  const axis = useSharedValue(IDLE);
  const [held, setHeld] = useState(false);
  const active = useRef<string | null>(null);
  const select = useStableCallback((from: string, direction: StoryDirection) => {
    // A committed worklet may arrive after a refresh or an account change.
    if (active.current === from) onTurn(direction);
  });
  const dismiss = useStableCallback(close);
  const sign = rtl ? -1 : 1;
  useLayoutEffect(() => {
    // Release the previous group after the controlled owner has changed the
    // item. This also covers a delayed fetch of the next highlight.
    active.current = groupId;
    value.value = 0;
    down.value = 0;
    axis.value = IDLE;
    setHeld(false);
    return () => {
      active.current = null;
      cancelAnimation(value);
      cancelAnimation(down);
    };
  }, [axis, down, groupId, value]);

  const { pan, turn } = useMemo(() => {
    function completeTurn(target: StoryDirection) {
      'worklet';
      axis.value = SETTLING;
      if (reduced) {
        runOnJS(select)(groupId, target);
        return;
      }
      const goal = target * sign;
      value.value = withTiming(
        goal,
        {
          duration: Math.max(110, Math.round(298 * Math.abs(goal - value.value))),
          easing: Easing.out(Easing.cubic),
        },
        (finished) => {
          if (finished) runOnJS(select)(groupId, target);
        },
      );
    }
    function restore() {
      'worklet';
      axis.value = SETTLING;
      const timing = { duration: reduced ? 0 : 190, easing: Easing.out(Easing.cubic) };
      down.value = withTiming(0, timing);
      value.value = withTiming(0, timing, (finished) => {
        if (finished) {
          axis.value = IDLE;
          runOnJS(setHeld)(false);
        }
      });
    }
    // Web starts a pan with (0, 0). Wait for real displacement, then
    // keep the axis locked until the gesture ends or is cancelled.
    function track(dx: number, dy: number) {
      'worklet';
      if (axis.value !== TRACKING || Math.max(Math.abs(dx), Math.abs(dy)) < 2) return;
      axis.value = Math.abs(dx) > Math.abs(dy) ? HORIZONTAL : VERTICAL;
    }
    const pan = Gesture.Pan()
      .minDistance(STORY_SLOP)
      .maxPointers(1)
      .onStart((event) => {
        'worklet';
        if (axis.value !== IDLE) return;
        runOnJS(setHeld)(true);
        axis.value = TRACKING;
        track(event.translationX, event.translationY);
      })
      .onUpdate((event) => {
        'worklet';
        track(event.translationX, event.translationY);
        if (reduced) return;
        if (axis.value === HORIZONTAL) {
          const raw = -event.translationX / width;
          const allowed = raw * sign > 0 ? hasNext : hasPrevious;
          value.value = allowed ? Math.max(-1, Math.min(1, raw)) : 0;
        } else if (axis.value === VERTICAL) {
          down.value = Math.max(0, event.translationY);
        }
      })
      .onFinalize((event, completed) => {
        'worklet';
        track(event.translationX, event.translationY);
        if (axis.value === TRACKING) restore();
        else if (axis.value === VERTICAL) {
          if (
            storyRelease(event.translationY, event.velocityY, Math.min(460, height), completed) ===
            1
          ) {
            axis.value = SETTLING;
            runOnJS(dismiss)();
          } else restore();
        } else if (axis.value === HORIZONTAL) {
          const toward = storyRelease(
            -event.translationX * sign,
            -event.velocityX * sign,
            width,
            completed,
          );
          if ((toward === 1 && hasNext) || (toward === -1 && hasPrevious)) completeTurn(toward);
          else restore();
        }
      });
    // Taps, the keyboard and completion of a timed item use the very same turn.
    const turn = (direction: StoryDirection) => {
      if ((direction === 1 ? !hasNext : !hasPrevious) || axis.value !== IDLE) return;
      setHeld(true);
      completeTurn(direction);
    };
    return { pan, turn };
  }, [
    axis,
    down,
    value,
    width,
    height,
    hasNext,
    hasPrevious,
    sign,
    reduced,
    select,
    dismiss,
    groupId,
  ]);
  return { held, pan, turn, value, down };
}
