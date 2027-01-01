import type React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { RiArrowGoBackLine } from '../icons/remix/RiArrowGoBackLine';
import { useTheme } from '../theme/use-theme';
import { resolveMessageBubblePaint } from './shared';
import type { MessageDirection } from './types';
import { IS_WEB } from '../styles/platform';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

/**
 * Swipe a bubble towards the centre to reply.
 *
 * NATIVE ONLY, deliberately. On web the same gesture is the browser's own text
 * selection and horizontal scroll, and a pan handler that wins that race takes
 * away the ability to select a message — which is the one thing people do with
 * a transcript in a browser. The web affordance is the context menu
 * (`onContextMenu`), which is already a prop on the bubble.
 *
 * Geometry: the bubble follows the finger up to `TRAVEL`, resisted past it, and
 * the reply glyph fades in once the gesture passes `THRESHOLD`. Release past
 * the threshold fires `onSwipeReply`; release short of it springs back. Both
 * releases animate home, so the row never stays displaced.
 *
 * The pan activates only past `ACTIVATE_X` TOWARDS the centre, so a vertical
 * flick through the transcript is still a scroll, a tap is still a tap and a
 * hold is still the bubble's long press. `activeOffsetX` names the range the
 * finger may travel WITHOUT activating (RNGH activates when `dx < start` or
 * `dx > end`), so the range must contain 0. It once read `[-9999, -12]` and
 * `[12, 9999]`, which exclude it: the pan activated on the first move event,
 * cancelled the JS responder, and holding a message on Android opened nothing. The detector also
 * passes `touchAction="pan-y"`: RNGH's web default is `touch-action: none`,
 * which would stop a touch browser scrolling the transcript from any bubble.
 * The web path above never mounts the detector today, so this is inert until
 * someone enables it — it is here so enabling it cannot freeze the transcript.
 */

const TRAVEL = 64;
const THRESHOLD = 44;
const ACTIVATE_X = 12;

export function SwipeToReply({
  direction,
  onSwipeReply,
  children,
  style,
}: {
  direction: MessageDirection;
  onSwipeReply?: () => void;
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  const theme = useTheme();
  const paint = resolveMessageBubblePaint(theme);
  const reducedMotion = usePrefersReducedMotion();
  // Incoming bubbles are dragged right, outgoing left — towards the centre in
  // both cases, so the gesture always means "pull this one out to answer it".
  const sign = direction === 'outgoing' ? -1 : 1;
  const translate = useSharedValue(0);
  const enabled = onSwipeReply !== undefined && !IS_WEB;

  const fire = (): void => onSwipeReply?.();

  const pan = Gesture.Pan()
    .enabled(enabled)
    .activeOffsetX(sign > 0 ? [-9999, ACTIVATE_X] : [-ACTIVATE_X, 9999])
    .failOffsetY([-12, 12])
    .onUpdate((event) => {
      const raw = event.translationX * sign;
      const clamped = raw <= 0 ? 0 : raw <= TRAVEL ? raw : TRAVEL + (raw - TRAVEL) * 0.2;
      translate.value = clamped * sign;
    })
    .onEnd(() => {
      if (Math.abs(translate.value) >= THRESHOLD) runOnJS(fire)();
      translate.value = reducedMotion ? 0 : withTiming(0, { duration: 180 });
    });

  const rowStyle = useAnimatedStyle(
    () => ({ transform: [{ translateX: translate.value }] }),
    IS_WEB ? [translate] : undefined,
  );
  const glyphStyle = useAnimatedStyle(
    () => ({
      opacity: Math.min(1, Math.abs(translate.value) / THRESHOLD),
    }),
    IS_WEB ? [translate] : undefined,
  );

  if (!enabled) return <View style={style}>{children}</View>;

  return (
    <View style={style}>
      <Animated.View
        aria-hidden
        pointerEvents="none"
        style={[
          {
            position: 'absolute',
            top: 0,
            bottom: 0,
            justifyContent: 'center',
            ...(sign > 0 ? { left: -28 } : { right: -28 }),
          },
          glyphStyle,
        ]}
      >
        <RiArrowGoBackLine width={18} height={18} fill={paint.muted} />
      </Animated.View>
      <GestureDetector gesture={pan} touchAction="pan-y">
        <Animated.View style={rowStyle}>{children}</Animated.View>
      </GestureDetector>
    </View>
  );
}
