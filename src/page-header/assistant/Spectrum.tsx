import { memo, useEffect, useId } from 'react';
import { PixelRatio, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedProps,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import Svg, {
  Defs,
  G,
  LinearGradient,
  Mask,
  Path,
  RadialGradient,
  Rect,
  Stop,
} from 'react-native-svg';
import { IS_WEB } from '../../styles/platform';
import { pointerEventsStyle } from '../../styles/pointer-events';
import {
  CAP,
  ORBIT,
  OUTSET,
  RADIUS,
  RAIL,
  REST,
  SPECTRUM,
  rotorMatrix,
  spectrumMask,
  type SpectrumProps,
} from './motion';

const AnimatedG = Animated.createAnimatedComponent(G<{ matrix?: number[] }>);
const point = (turn: number) =>
  [Math.sin(turn * 2 * Math.PI), -Math.cos(turn * 2 * Math.PI)] as const;
// SVG has no conic gradient. Interpolate the same stops along the chords
// of the rim. Rotating a single group leaves all paint servers stationary.
const sectors = SPECTRUM.slice(1).map((end, index) => {
  const start = SPECTRUM[index] ?? SPECTRUM[0];
  const [x1, y1] = point(start[0]);
  const [x2, y2] = point(end[0]);
  const [x, y] = point(end[0] + 0.001);
  return { start, end, x1, y1, x2, y2, d: `M0 0L${4 * x1} ${4 * y1}L${4 * x} ${4 * y}Z` };
});

export const Spectrum = memo(function Spectrum({ width, height, dark, animate }: SpectrumProps) {
  const name = `assistant${useId().replace(/[^a-z0-9]/gi, '')}`;
  const phase = useSharedValue(REST);
  const { box, inset, cap, rail } = spectrumMask(width, height, PixelRatio.get());
  const diameter = 2 * RADIUS * height;
  useEffect(() => {
    phase.value = REST;
    if (animate) phase.value = withTiming(REST + 1, { duration: ORBIT, easing: Easing.linear });
    return () => cancelAnimation(phase);
  }, [animate, phase]);
  const transform = useAnimatedProps(
    () => ({ matrix: rotorMatrix(phase.value, width, height) }),
    IS_WEB ? [phase, width, height] : undefined,
  );
  const color = dark ? 2 : 1;
  return (
    <View
      aria-hidden
      style={[
        {
          position: 'absolute',
          left: inset,
          right: inset,
          top: -OUTSET * height,
          bottom: -OUTSET * height,
        },
        pointerEventsStyle('none'),
      ]}
    >
      <Svg width="100%" height="100%" viewBox={`0 0 ${box} ${diameter}`} preserveAspectRatio="none">
        <Defs>
          {[1, 0].map((side) => (
            <RadialGradient key={side} id={name + side} cx={side} cy={0.5} rx={1} ry={0.5}>
              {CAP.map(({ offset, opacity }) => (
                <Stop key={offset} offset={offset} stopColor="white" stopOpacity={opacity} />
              ))}
            </RadialGradient>
          ))}
          <LinearGradient id={`${name}rail`} x1="0%" x2="0%" y1="0%" y2="100%">
            {RAIL.map(({ offset, opacity }) => (
              <Stop key={offset} offset={offset} stopColor="white" stopOpacity={opacity} />
            ))}
          </LinearGradient>
          <Mask
            id={name}
            x={0}
            y={0}
            width={box}
            height={diameter}
            maskUnits="userSpaceOnUse"
            maskType="alpha"
          >
            <Rect width={cap} height={diameter} fill={`url(#${name}1)`} />
            {rail > 0 && <Rect x={cap} width={rail} height={diameter} fill={`url(#${name}rail)`} />}
            <Rect x={cap + rail} width={cap} height={diameter} fill={`url(#${name}0)`} />
          </Mask>
          {sectors.map(({ start, end, x1, y1, x2, y2 }, index) => (
            <LinearGradient
              key={start[0]}
              id={`${name}field${index}`}
              gradientUnits="userSpaceOnUse"
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
            >
              <Stop offset={0} stopColor={start[color]} stopOpacity={start[3]} />
              <Stop offset={1} stopColor={end[color]} stopOpacity={end[3]} />
            </LinearGradient>
          ))}
        </Defs>
        <G mask={`url(#${name})`}>
          <AnimatedG transform={rotorMatrix(REST, width, height)} animatedProps={transform}>
            {sectors.map(({ start, d }, index) => (
              <Path key={start[0]} d={d} fill={`url(#${name}field${index})`} />
            ))}
          </AnimatedG>
        </G>
      </Svg>
    </View>
  );
});
