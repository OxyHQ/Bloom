import { useLayoutEffect, useRef, useState } from 'react';
import {
  cancelAnimation,
  Easing,
  runOnJS,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useStorySession } from '../chat-indicators/StoryCollection';
import { useStableCallback } from '../motion/gestures';
import { ringTransform, type StoryFrame } from './story-stage';

export const STORY_EXIT_MS = 205;

/** Resolve the visible ring once on entry, then again for the current group on
 * exit. Virtualized or off-screen sources use a short in-place transition. */
export function useStoryOpening(
  groupId: string,
  stage: StoryFrame,
  reduced: boolean,
  onClose: () => void,
) {
  const session = useStorySession();
  const present = session?.present;
  const [phase, setPhase] = useState<'opening' | 'reading' | 'closing'>(
    reduced ? 'reading' : 'opening',
  );
  const sequence = useRef(0);
  const closing = useRef(false);
  const progress = useSharedValue(reduced ? 1 : 0);
  const origin = useSharedValue(ringTransform(stage));
  const finish = useStableCallback(onClose);
  const frame = useRef<number | null>(null);

  const transfer = useStableCallback((exit: boolean) => {
    if (closing.current) return;
    closing.current = exit;
    const ticket = ++sequence.current;
    if (frame.current !== null) cancelAnimationFrame(frame.current);
    if (reduced) {
      if (exit) finish();
      else {
        progress.value = 1;
        setPhase('reading');
      }
      return;
    }
    // Tell the host as soon as a close is accepted, including while
    // measuring the target ring. A cancelled preview leaves it open.
    setPhase(exit ? 'closing' : 'opening');
    const node = session?.find(groupId);
    let resolved = false;
    function animate(rect?: StoryFrame) {
      if (resolved || sequence.current !== ticket) return;
      resolved = true;
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      frame.current = null;
      origin.value = ringTransform(stage, rect);
      progress.value = withTiming(
        exit ? 0 : 1,
        {
          duration: exit ? STORY_EXIT_MS : 260,
          easing: Easing.out(Easing.cubic),
        },
        (finished) => {
          if (!finished) return;
          if (exit) runOnJS(finish)();
          else runOnJS(setPhase)('reading');
        },
      );
    }

    if (!node?.measureInWindow) {
      animate();
      return;
    }
    // A ring recycled before Android services measureInWindow has no callback.
    frame.current = requestAnimationFrame(() => {
      frame.current = requestAnimationFrame(() => animate());
    });
    node.measureInWindow((x, y, width, height) => {
      const visible =
        x + width > 0 &&
        x < stage.width + stage.x * 2 &&
        y + height > 0 &&
        y < stage.height + stage.y * 2;
      animate(visible ? { x, y, width, height } : undefined);
    });
  });
  useLayoutEffect(() => {
    present?.(true);
    transfer(false);
    return () => {
      sequence.current++;
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      cancelAnimation(progress);
      present?.(false);
    };
  }, [present, progress, transfer]);

  const close = useStableCallback(() => transfer(true));
  return {
    origin,
    progress,
    transferring: phase !== 'reading',
    exiting: phase === 'closing',
    close,
  };
}
