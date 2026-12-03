import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  typingDotCount,
  typingDotGap,
  typingDurationMS,
  typingHeight,
  typingLift,
  typingRestOpacity,
  typingStaggerMS,
} from './typing-wave.generated';
import type { TypingWaveProps } from './types';

const dots = Array.from({ length: typingDotCount }, (_, index) => index);

function Dot({
  size,
  color,
  delay,
  animate,
}: {
  size: number;
  color: string;
  delay: number;
  animate: boolean;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(progress);
    if (!animate) {
      progress.value = 0;
      return;
    }
    const easing = Easing.inOut(Easing.quad);
    progress.value = withDelay(
      delay,
      withRepeat(
        withSequence(
          withTiming(1, { duration: typingDurationMS / 3, easing }),
          withTiming(0, { duration: typingDurationMS / 3, easing }),
          withTiming(0, { duration: typingDurationMS / 3, easing }),
        ),
        -1,
        false,
      ),
    );
    return () => cancelAnimation(progress);
  }, [animate, delay, progress]);

  // Standing still at the ANIMATED resting opacity would leave a reduced-motion
  // reader with three very faint dots and no movement to explain them, so the
  // static form is fully opaque.
  const animated = useAnimatedStyle(
    () => ({
      opacity: animate ? typingRestOpacity + progress.value * (1 - typingRestOpacity) : 1,
      transform: [{ translateY: animate ? -progress.value * size * typingLift : 0 }],
    }),
    [animate, progress, size],
  );

  return (
    <Animated.View
      style={[
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
        animated,
      ]}
    />
  );
}

export function TypingWave({ size, color, animate }: TypingWaveProps) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: typingHeight(size),
        gap: typingDotGap(size),
      }}
    >
      {dots.map((index) => (
        <Dot
          key={index}
          size={size}
          color={color}
          delay={index * typingStaggerMS}
          animate={animate}
        />
      ))}
    </View>
  );
}
