import { type ReactNode, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useBorderBoxSize } from '../hooks/use-border-box-size';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { IS_WEB } from '../styles/platform';
import { surfacePresenceStyle, useSurfacePresenceContent } from '../surface/use-surface-presence';
import { useIsomorphicLayoutEffect } from '../theme/use-isomorphic-layout-effect';
import { CHAT_DISC_SIZE, CONTROL_SIZE } from './bar-layout';
import { actionTransitionMS as SWAP_MS, innerGap, outerGap } from './composer-bar.generated';

type SlotProps = { placement: 'inside' | 'outside'; children?: ReactNode };
type MotionProps = SlotProps & { shown: boolean; duration: number; width: number; gap: number };
const CSS_EASE = 'cubic-bezier(0, 0, 0.2, 1)';
const EASE = Easing.bezier(0, 0, 0.2, 1);

function WebActionMotion({ placement, shown, duration, width, gap, children }: MotionProps) {
  const body = useRef<HTMLDivElement>(null);
  const presence = shown ? 1 : 0;
  useSurfacePresenceContent(body, { presence, duration, easing: CSS_EASE });
  const timing = `${duration}ms ${CSS_EASE}`;
  return (
    <div
      data-bloom-composer-action={placement}
      inert={!shown}
      aria-hidden={!shown}
      style={{
        display: 'flex',
        justifyContent: 'flex-end',
        flexShrink: 0,
        width: shown ? width + gap : 0,
        marginInlineStart: -gap,
        transform: shown ? 'scale(1)' : 'scale(0.8)',
        transition: duration ? `width ${timing}, transform ${timing}` : 'none',
        pointerEvents: shown ? 'auto' : 'none',
      }}
    >
      <div
        ref={body}
        style={
          { flexShrink: 0, ...surfacePresenceStyle(presence, duration) } as React.CSSProperties
        }
      >
        {children}
      </div>
    </div>
  );
}

function NativeActionMotion({ shown, duration, width, gap, children }: MotionProps) {
  const progress = useSharedValue(shown ? 1 : 0);
  useEffect(() => {
    const next = shown ? 1 : 0;
    progress.value = duration ? withTiming(next, { duration, easing: EASE }) : next;
  }, [shown, duration, progress]);
  const motion = useAnimatedStyle(
    () => ({
      width: progress.value * (width + gap),
      opacity: progress.value,
      transform: [{ scale: 0.8 + 0.2 * progress.value }],
    }),
    [progress, width, gap],
  );
  return (
    <Animated.View
      pointerEvents={shown ? 'auto' : 'none'}
      accessibilityElementsHidden={!shown}
      importantForAccessibility={shown ? 'auto' : 'no-hide-descendants'}
      style={[
        { flexShrink: 0, flexDirection: 'row', justifyContent: 'flex-end', marginStart: -gap },
        motion,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const ActionMotion = IS_WEB ? WebActionMotion : NativeActionMotion;

/** Return the icon and its gap to the field together. A leaving control is only visual. */
export function ComposerActionSlot({ placement, children }: SlotProps) {
  const shown = children != null;
  const reduced = usePrefersReducedMotion();
  const duration = reduced ? 0 : SWAP_MS;
  const previous = useRef<ReactNode>(null);
  const [retained, setRetained] = useState(shown);
  if (shown && !retained) setRetained(true);
  useIsomorphicLayoutEffect(() => {
    if (shown) previous.current = children;
  }, [shown, children]);
  useEffect(() => {
    if (shown || !retained) return;
    const release = () => {
      previous.current = null;
      setRetained(false);
    };
    if (!duration) {
      release();
      return;
    }
    const timer = setTimeout(release, duration);
    return () => clearTimeout(timer);
  }, [shown, retained, duration]);

  const outside = placement === 'outside';
  const [width, setWidth] = useState(outside ? CHAT_DISC_SIZE : CONTROL_SIZE);
  const measure = useBorderBoxSize(({ width: measured }) => {
    if (measured > 0) setWidth(measured);
  });
  return (
    <ActionMotion
      placement={placement}
      shown={shown}
      duration={duration}
      width={width}
      gap={outside ? outerGap : innerGap}
    >
      {shown || (retained && !reduced) ? (
        <View {...measure} style={{ alignSelf: 'flex-end', flexShrink: 0 }}>
          {shown ? children : previous.current}
        </View>
      ) : null}
    </ActionMotion>
  );
}
