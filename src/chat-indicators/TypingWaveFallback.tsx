import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import {
  typingDotCount,
  typingDotGap,
  typingDurationMS,
  typingHeight,
  typingLift,
  typingRestOpacity,
  typingSamples,
  typingStaggerMS,
} from './typing-wave.generated';

export type TypingWaveProps = { size: number; color: string; animate: boolean };
const indices = Array.from({ length: typingDotCount }, (_, i) => i);

function Dot({
  index,
  size,
  color,
  animate,
  elapsed,
}: TypingWaveProps & { index: number; elapsed: SharedValue<number> }) {
  const motion = useAnimatedStyle(() => {
    // At the start of the first cycle every staggered dot is still in its resting interval.
    const offset = (elapsed.value - index * typingStaggerMS + typingDurationMS) % typingDurationMS;
    const position = (offset / typingDurationMS) * (typingSamples.length - 1);
    const lower = Math.floor(position);
    // Modulo bounds the position strictly below the final, duplicated sample.
    const first = typingSamples[lower] ?? 0;
    const second = typingSamples[lower + 1] ?? first;
    const progress = first + (second - first) * (position - lower);
    return {
      opacity: animate ? typingRestOpacity + progress * (1 - typingRestOpacity) : 1,
      transform: [{ translateY: animate ? -progress * size * typingLift : 0 }],
    };
  }, [animate, elapsed, index, size]);
  return (
    <Animated.View
      style={[
        { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
        motion,
      ]}
    />
  );
}

/** Compatibility renderer used by native apps which have not linked the single-draw surface. */
export function TypingWave(props: TypingWaveProps) {
  const elapsed = useSharedValue(0);
  useEffect(() => {
    elapsed.value = 0;
    if (props.animate)
      elapsed.value = withRepeat(
        withTiming(typingDurationMS, { duration: typingDurationMS, easing: Easing.linear }),
        -1,
        false,
      );
    return () => cancelAnimation(elapsed);
  }, [elapsed, props.animate]);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: typingHeight(props.size),
        gap: typingDotGap(props.size),
      }}
    >
      {indices.map((index) => (
        <Dot key={index} index={index} elapsed={elapsed} {...props} />
      ))}
    </View>
  );
}
