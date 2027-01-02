import { memo, useEffect, useId } from 'react';
import { View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Defs,
  Ellipse,
  FeGaussianBlur,
  Filter,
  LinearGradient,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { useTheme } from '../../theme/use-theme';
import { IS_WEB } from '../../styles/platform';
import { pointerEventsStyle } from '../../styles/pointer-events';
import { BREATH, crest, lip, signal, voicePalette } from './aqua';
import type { SpectrumProps } from './motion';

const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedEllipse = Animated.createAnimatedComponent(Ellipse);

type VoiceProps = SpectrumProps & { accent: string };

const Voice = memo(function Voice({ width, height, accent, dark, animate }: VoiceProps) {
  const id = `aqua${useId().replace(/[^a-z0-9]/gi, '')}`;
  const t = useSharedValue(0);
  useEffect(() => {
    t.value = 0;
    if (animate)
      t.value = withRepeat(withTiming(1, { duration: BREATH, easing: Easing.linear }), -1);
    return () => cancelAnimation(t);
  }, [animate, t]);
  const path = useAnimatedProps(
    () => ({ d: lip(width, height, signal(t.value, !animate)) }),
    IS_WEB ? [width, height, animate, t] : undefined,
  );
  const peak = useAnimatedProps(
    () => crest(width, height, signal(t.value, !animate)),
    IS_WEB ? [width, height, animate, t] : undefined,
  );
  const theme = useTheme();
  const colors = voicePalette(accent, dark, theme.colors.backgroundTertiary, theme.colors.text);
  const pad = height * 0.34;
  const left = Math.max(0, width - height * 2.2);
  return (
    <View
      aria-hidden
      style={[
        { position: 'absolute', inset: -pad, opacity: colors.opacity },
        pointerEventsStyle('none'),
      ]}
    >
      <Svg
        width="100%"
        height="100%"
        viewBox={`${-pad} ${-pad} ${width + 2 * pad} ${height + 2 * pad}`}
        preserveAspectRatio="none"
      >
        <Defs>
          <Filter id={`${id}soft`} x="-40%" y="-50%" width="180%" height="200%">
            <FeGaussianBlur stdDeviation={height * 0.072} />
          </Filter>
          {(['body', 'volume'] as const).map((part) => (
            <LinearGradient
              key={part}
              id={id + part}
              gradientUnits="userSpaceOnUse"
              x1={left}
              y1={0}
              x2={width}
              y2={0}
            >
              {colors[part].map(([offset, color, alpha]) => (
                <Stop key={offset} offset={offset} stopColor={color} stopOpacity={alpha} />
              ))}
            </LinearGradient>
          ))}
          <RadialGradient id={`${id}crest`} cx="50%" cy="50%" r="50%">
            {colors.crest.map(([offset, color, alpha]) => (
              <Stop key={offset} offset={offset} stopColor={color} stopOpacity={alpha} />
            ))}
          </RadialGradient>
        </Defs>
        <Rect width={width} height={height} rx={height / 2} fill={`url(#${id}body)`} />
        <AnimatedPath animatedProps={path} filter={`url(#${id}soft)`} fill={`url(#${id}volume)`} />
        <AnimatedEllipse animatedProps={peak} fill={`url(#${id}crest)`} />
      </Svg>
    </View>
  );
});

export default Voice;
