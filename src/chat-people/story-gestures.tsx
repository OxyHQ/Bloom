import { createContext, type ReactElement, useContext, useMemo, useRef, useState } from 'react';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';

import { useStableCallback } from '../motion/gestures';
import { IS_WEB } from '../styles/platform';
import { STORY_SLOP } from './story-stage';

export const StoryGestureContext = createContext<ReturnType<typeof Gesture.Pan> | null>(null);

const HOLD_MS = 200;

export function useStoryGestures(paused: boolean, onPauseChange?: (value: boolean) => void) {
  const pan = useContext(StoryGestureContext);
  const ownsPause = useRef(false);
  const [holding, setHolding] = useState(false);
  const start = useStableCallback(() => {
    if (paused || ownsPause.current || !onPauseChange) return;
    ownsPause.current = true;
    setHolding(true);
    onPauseChange(true);
  });
  const release = useStableCallback(() => {
    // Never resume a manual pause. A release may arrive before React commits
    // the render that hid the controls, e.g. on a system cancellation.
    if (!ownsPause.current) return;
    ownsPause.current = false;
    setHolding(false);
    onPauseChange?.(false);
  });
  // Android can take the pointer for system Back and end the native pan
  // without sending Pressable a release. Let one recognizer own that stream.
  const nativeHold = !IS_WEB && !!pan && !!onPauseChange;
  const gesture = useMemo(() => {
    if (!pan || !nativeHold) return pan;
    const longPress = Gesture.LongPress()
      .minDuration(HOLD_MS)
      .maxDistance(STORY_SLOP)
      .runOnJS(true)
      .onStart(start)
      .onFinalize(release);
    return Gesture.Race(pan, longPress);
  }, [pan, nativeHold, start, release]);
  const hold =
    onPauseChange && !nativeHold
      ? { delayLongPress: HOLD_MS, onLongPress: start, onPressOut: release }
      : undefined;
  return { holding, gesture, hold };
}

/** Only the two tap regions capture a swipe. Sticker, header and reply
 * controls above them keep their own gestures and text selection. */
export function StorySwipeTarget({
  children,
  gesture,
}: {
  children: ReactElement;
  gesture: ReturnType<typeof useStoryGestures>['gesture'];
}) {
  if (!gesture) return children;
  return (
    <GestureDetector gesture={gesture} touchAction="none">
      {children}
    </GestureDetector>
  );
}
