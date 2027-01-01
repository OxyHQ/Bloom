import { IS_WEB } from '../styles/platform';
import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';

/** Shared track and arc; callers decide whether status motion is appropriate. */
export function SpinnerRing({
  size,
  color,
  animated: animate = true,
  strokeWidth,
}: {
  size: number;
  color: string;
  animated?: boolean;
  strokeWidth?: number;
}) {
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (animate) {
      rotation.value = 0;
      rotation.value = withRepeat(
        withTiming(360, { duration: 800, easing: Easing.linear }),
        -1,
        false,
      );
    }
    return () => cancelAnimation(rotation);
  }, [rotation, animate]);

  const animated = useAnimatedStyle(
    () => ({ transform: [{ rotate: `${rotation.value}deg` }] }),
    IS_WEB ? [rotation] : undefined,
  );

  const stroke = strokeWidth ?? Math.max(2, Math.round(size / 10));
  const ring = { width: size, height: size, borderRadius: size / 2, borderWidth: stroke } as const;
  return (
    <View pointerEvents="none" style={{ width: size, height: size }}>
      {/* The track: the whole ring, faint. Opacity rather than an alpha colour. */}
      <View style={[ring, { position: 'absolute', borderColor: color, opacity: 0.3 }]} />
      <Animated.View
        style={[
          ring,
          {
            borderTopColor: 'transparent',
            borderRightColor: 'transparent',
            borderBottomColor: 'transparent',
            borderLeftColor: color,
          },
          animated,
        ]}
      />
    </View>
  );
}
