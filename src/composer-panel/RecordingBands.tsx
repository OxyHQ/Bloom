import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import {
  bandWidth,
  bandGap,
  minimumScale,
  restingScale,
  recordingBands,
  type RecordingBand,
} from '../chat-composer/recording-meter.generated';
import { IS_WEB } from '../styles/platform';
import type { WebCssStyle } from '../styles/web-view-style';

const EASE_IN_OUT = Easing.bezier(0.42, 0, 0.58, 1);

type BandProps = { bar: RecordingBand; color: string; active: boolean };

const bandStyle = (bar: RecordingBand, color: string) => ({
  width: bandWidth,
  height: bar.height,
  borderRadius: 9999,
  backgroundColor: color,
});

function NativeBand({ bar, color, active }: BandProps) {
  const scale = useSharedValue(restingScale);
  useEffect(() => {
    if (!active) {
      scale.value = restingScale;
      return;
    }
    const half = bar.periodMS / 2;
    scale.value = minimumScale;
    scale.value = withRepeat(
      withSequence(
        withTiming(1, { duration: half, easing: EASE_IN_OUT }),
        withTiming(minimumScale, { duration: half, easing: EASE_IN_OUT }),
      ),
      -1,
    );
    return () => cancelAnimation(scale);
  }, [active, bar.periodMS, scale]);
  const nativeStyle = useAnimatedStyle(() => ({ transform: [{ scaleY: scale.value }] }), [scale]);

  return <Animated.View style={[bandStyle(bar, color), nativeStyle]} />;
}

function WebBand({ bar, color, active }: BandProps) {
  const motion: WebCssStyle = active
    ? {
        animation: `bloom-composer-mic-bars ${bar.periodMS}ms ease-in-out ${bar.webOffsetMS}ms infinite`,
      }
    : { transform: [{ scaleY: restingScale }] };
  return <View style={[bandStyle(bar, color), motion]} />;
}

const MicBar = IS_WEB ? WebBand : NativeBand;

export function RecordingBands({ color, active }: { color: string; active: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: bandGap }}>
      {recordingBands.map((bar) => (
        <MicBar key={bar.periodMS} bar={bar} color={color} active={active} />
      ))}
    </View>
  );
}
