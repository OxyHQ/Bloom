import { IS_WEB } from '../styles/platform';
import { useEffect, useRef } from 'react';
import Animated, {
  cancelAnimation,
  Easing,
  type SharedValue,
  useAnimatedProps,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import {
  TRACE_DRAW_MS,
  TRACE_FINISH_MS,
  TRACE_LEG_MS,
  traceFrame,
  traceSegment,
} from './trace-frame';

const Ink = Animated.createAnimatedComponent(Path);

export interface TraceDrawing {
  /** The resting silhouette and each centre line share the same drawing coordinates. */
  readonly viewBox: string;
  readonly outline: string;
  readonly strokeWidth: number;
  /** Premeasured centre lines. No DOM or native layout reads during a gesture. */
  readonly strokes: readonly { readonly path: string; readonly length: number }[];
}

export interface TraceMarkProps {
  drawing: TraceDrawing;
  size: number;
  color: string;
  accentColor: string;
  /** Drag distance relative to the refresh threshold. */
  progress?: SharedValue<number>;
  refreshing: boolean;
}

type Frame = Readonly<Pick<SharedValue<ReturnType<typeof traceFrame>>, 'value'>>;

function Stroke({
  frame,
  path,
  length,
  offset,
  total,
  color,
  width,
}: {
  frame: Frame;
  path: string;
  length: number;
  offset: number;
  total: number;
  color: string;
  width: number;
}) {
  const track = useAnimatedProps(
    () => ({ strokeOpacity: frame.value.track }),
    IS_WEB ? [frame] : undefined,
  );
  const ink = useAnimatedProps(
    () => {
      const { start, end } = frame.value;
      return traceSegment(start * total, end * total, offset, length);
    },
    IS_WEB ? [frame, total, offset, length] : undefined,
  );
  const shape = {
    d: path,
    fill: 'none',
    stroke: color,
    strokeWidth: width,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
  } as const;
  return (
    <>
      <Ink {...shape} animatedProps={track} />
      <Ink {...shape} animatedProps={ink} />
    </>
  );
}

/** Draws an app mark as a pull indicator, loops during work and finishes in place.
 * Keep the press target and its localized label on the surrounding control. */
export function TraceMark({
  drawing,
  color,
  size,
  accentColor,
  progress,
  refreshing,
}: TraceMarkProps) {
  const reduced = usePrefersReducedMotion();
  const travel = useSharedValue(refreshing ? 1 : -1);
  const finish = useSharedValue(-1);
  const rebound = useSharedValue(0);
  const wasRefreshing = useRef(false);
  useEffect(() => {
    if (refreshing) {
      finish.value = -1;
      travel.value = 1;
      if (!reduced) {
        rebound.value = Math.max(0, Math.min(1, progress?.value ?? 0));
        rebound.value = withTiming(0, { duration: 300, easing: Easing.out(Easing.cubic) });
        travel.value = withRepeat(
          withTiming(0, {
            duration: TRACE_LEG_MS,
            easing: Easing.inOut(Easing.quad),
          }),
          -1,
          true,
        );
      }
    } else if (wasRefreshing.current) {
      travel.value = -1;
      rebound.value = 0;
      finish.value = reduced ? TRACE_DRAW_MS : 0;
      finish.value = withTiming(TRACE_FINISH_MS, {
        duration: TRACE_FINISH_MS - (reduced ? TRACE_DRAW_MS : 0),
        easing: Easing.linear,
      });
    } else {
      finish.value = -1;
    }
    wasRefreshing.current = refreshing;
    return () => {
      cancelAnimation(travel);
      cancelAnimation(finish);
      cancelAnimation(rebound);
    };
  }, [finish, progress, rebound, reduced, refreshing, travel]);

  const frame = useDerivedValue(
    () => {
      const active = travel.value >= 0;
      const pull = active ? rebound.value : (progress?.value ?? 0);
      return traceFrame(pull, travel.value, pull > 0 ? -1 : finish.value, reduced);
    },
    IS_WEB ? [travel, rebound, progress, finish, reduced] : undefined,
  );
  const style = useAnimatedStyle(
    () => ({ transform: [{ scale: frame.value.scale }] }),
    IS_WEB ? [frame] : undefined,
  );
  const halo = useAnimatedProps(
    () => ({ strokeOpacity: frame.value.halo }),
    IS_WEB ? [frame] : undefined,
  );
  const mark = useAnimatedProps(
    () => ({ fillOpacity: frame.value.mark }),
    IS_WEB ? [frame] : undefined,
  );
  const total = drawing.strokes.reduce((sum, stroke) => sum + stroke.length, 0);
  let offset = 0;
  return (
    <Animated.View
      style={[{ width: size, height: size }, style]}
      pointerEvents="none"
      accessible={false}
    >
      <Svg width={size} height={size} viewBox={drawing.viewBox} style={{ overflow: 'visible' }}>
        <Ink
          d={drawing.outline}
          stroke={accentColor}
          fill="none"
          strokeWidth={drawing.strokeWidth * 0.84}
          strokeLinejoin="round"
          animatedProps={halo}
        />
        {drawing.strokes.map(({ path, length }) => {
          const start = offset;
          offset += length;
          return (
            <Stroke
              key={path}
              path={path}
              length={length}
              offset={start}
              total={total}
              frame={frame}
              color={color}
              width={drawing.strokeWidth}
            />
          );
        })}
        <Ink d={drawing.outline} fill={color} animatedProps={mark} />
      </Svg>
    </Animated.View>
  );
}
