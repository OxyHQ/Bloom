import { useLayoutEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { IS_WEB } from '../../styles/platform';
import { Text } from '../../typography/Typography';
import type { CaptionProps } from './types';

const AnimatedView = Animated.createAnimatedComponent(View);
const pace = Easing.bezier(0.4, 0, 0.2, 1);

type LiveProps = Pick<
  CaptionProps,
  'color' | 'text' | 'rtl' | 'variant' | 'maxScale' | 'height'
> & {
  width: number;
  reduced: boolean;
};

/** Follow a phrase as it arrives. Keep only its measured width, never a
 * second copy of the transcript. A new speaker/phrase gets a fresh rail. */
export function LiveCaption({
  width,
  height,
  reduced,
  text,
  color,
  rtl,
  variant,
  maxScale,
}: LiveProps) {
  const [ink, setInk] = useState(0);
  const previous = useRef<number | null>(null);
  const direction = rtl ? -1 : 1;
  const edge = Math.min(width / 6, Math.max(4, Math.round(height * 0.19)));
  const x = useSharedValue(direction * width);
  useLayoutEffect(() => {
    if (!ink || reduced) {
      previous.current = null;
      return;
    }
    const from = ink <= width ? (width - ink) / 2 : edge;
    const end = ink <= width ? from : width - ink - edge;
    const start = previous.current ?? from;
    const first = previous.current === null;
    previous.current = end;
    const run = end - start;
    const steps = Math.min(
      16,
      Math.max(1, Math.ceil(Math.abs(run) / Math.max(1, (width - 2 * edge) * 0.72))),
    );
    const duration = Math.max(24, Math.round((1000 * Math.abs(run)) / steps / (height * 3.65)));
    const sequence = first ? [withTiming(direction * from, { duration: 180, easing: pace })] : [];
    if (Math.abs(run) > 0.5) {
      for (let i = 1; i <= steps; i++) {
        const move = withTiming(direction * (start + (run * i) / steps), {
          duration,
          easing: pace,
        });
        sequence.push(i > 1 ? withDelay(720, move) : first ? withDelay(420, move) : move);
      }
    }
    if (sequence.length) x.value = withSequence(...sequence);
  }, [ink, width, height, reduced, edge, x, direction]);
  const rail = useAnimatedStyle(
    () => ({ transform: [{ translateX: x.value }] }),
    IS_WEB ? [x] : undefined,
  );
  return (
    <View
      style={{
        width: '100%',
        height,
        justifyContent: 'center',
        overflow: 'hidden',
        borderRadius: height / 2,
      }}
    >
      {reduced ? (
        <Text
          variant={variant}
          maxFontSizeMultiplier={maxScale}
          numberOfLines={1}
          ellipsizeMode="head"
          style={{ color, textAlign: 'center', paddingHorizontal: edge }}
        >
          {text}
        </Text>
      ) : (
        <AnimatedView
          style={[{ position: 'absolute', start: 0, width: 4096, alignItems: 'flex-start' }, rail]}
        >
          <Text
            variant={variant}
            maxFontSizeMultiplier={maxScale}
            numberOfLines={1}
            onLayout={(e) => setInk(e.nativeEvent.layout.width)}
            style={{ color }}
          >
            {text}
          </Text>
        </AnimatedView>
      )}
    </View>
  );
}
