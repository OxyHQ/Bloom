import { useEffect, useMemo, useRef, useState } from 'react';
import { Easing, View } from 'react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
} from 'react-native-svg';
import { useBorderBoxSize } from '../hooks/use-border-box-size';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { useSameItems } from '../motion/same-items';
import { MOTION } from '../motion/tokens';
import { useSvgIdPrefix } from '../styles/svg-id';
import { Text } from '../typography';
import { linearPath, pointX, type Point } from './geometry';
import { priceAt, priceMorph, priceSeries, type PriceScale } from './price-geometry';
import { PlotScrubber } from './primitives/PlotScrubber';
import { useChartCardPalette } from './primitives/use-chart-palette';
import { lerp, playChartProgress } from './use-chart-progress';

export const PRICE_LABEL_ROOM = 24;

interface Frame {
  line: readonly Point[];
  bars: readonly Point[];
  reference: number;
  reveal: number;
}

// Start from the frame actually on screen, including during a live update.
// An equal series from the host rerendering its headline never replays.
function usePriceFrame(scale: PriceScale) {
  const reduced = usePrefersReducedMotion();
  const line = useSameItems(scale.line);
  const bars = useSameItems(scale.bars);
  const reference = scale.reference ?? 0;
  const target = useMemo(
    () => ({ line: priceSeries(line), bars: priceSeries(bars), reference, reveal: 1 }),
    [line, bars, reference],
  );
  const [frame, setFrame] = useState<Frame>({ ...target, reveal: 0 });
  const current = useRef<Frame | null>(null);
  const instant = reduced || typeof requestAnimationFrame !== 'function';
  useEffect(() => {
    const from = current.current;
    if (instant || from === target) {
      current.current = target;
      setFrame(target);
      return;
    }
    const motion = from ? MOTION.roll : MOTION.restack;
    const lineAt = from ? priceMorph(from.line, target.line) : null;
    const barsAt = from && target.bars.length ? priceMorph(from.bars, target.bars) : null;
    const [x1, y1, x2, y2] = motion.easing;
    return playChartProgress(motion.duration, Easing.bezier(x1, y1, x2, y2), (t) => {
      const next =
        t >= 1
          ? target
          : {
              line: lineAt?.(t) ?? target.line,
              bars: barsAt?.(t) ?? target.bars,
              reference: lerp(from?.reference ?? target.reference, target.reference, t),
              reveal: lerp(from?.reveal ?? 0, 1, t),
            };
      current.current = next;
      setFrame(next);
    });
  }, [target, instant]);
  return instant ? target : frame;
}

interface PricePlotProps {
  scale: PriceScale;
  rose: boolean;
  height: number;
  active: number | null;
  onChange: (index: number | null) => void;
  label: string;
  valueText: string;
  testID?: string;
}

/** Plot inside a measured parent. Keep frame updates out of the range buttons and caller. */
function PriceTrace({
  width,
  height,
  scale,
  rose,
  active,
  testID,
}: Pick<PricePlotProps, 'height' | 'scale' | 'rose' | 'active' | 'testID'> & { width: number }) {
  const palette = useChartCardPalette();
  const stroke = (rose ? palette.positive : palette.negative).foreground;
  const id = useSvgIdPrefix('bloom-price');
  const { line, bars, reveal, reference } = usePriceFrame(scale);
  const path = useMemo(
    () => linearPath(line.map(({ x, y }) => ({ x: x * width, y: (1 - y) * height }))),
    [line, width, height],
  );
  // One path for all volume marks, even for long histories.
  const volume = useMemo(
    () =>
      bars
        .filter((p) => p.y > 0)
        .map((p) => `M${p.x * width},${height}V${(1 - p.y) * height}`)
        .join(''),
    [bars, width, height],
  );
  const barWidth = Math.min(6, Math.max(1, (0.6 * width) / Math.max(1, scale.bars.length - 1)));
  const x =
    active === null
      ? null
      : pointX(active, scale.line.length, { left: 0, right: width, top: 0, bottom: height });
  const closeY = height * (1 - reference);
  return (
    <Svg width={width} height={height} pointerEvents="none" style={{ overflow: 'visible' }}>
      <Defs>
        <LinearGradient id={`${id}fill`} x1="0" y1="0" x2="0" y2="1">
          <Stop offset="0" stopColor={stroke} stopOpacity={0.32} />
          <Stop offset="1" stopColor={stroke} stopOpacity={0} />
        </LinearGradient>
        <ClipPath id={`${id}reveal`}>
          <Rect x={0} y={0} width={width * reveal} height={height} />
        </ClipPath>
      </Defs>
      <Line
        x1={0}
        x2={width}
        y1={closeY}
        y2={closeY}
        stroke={palette.textTertiary}
        strokeDasharray="2 3"
        strokeWidth={1}
        testID={testID ? `${testID}-reference` : undefined}
      />
      <G clipPath={`url(#${id}reveal)`}>
        {line.length > 1 ? (
          <>
            <Path
              d={`${path}L${width},${height}L0,${height}Z`}
              fill={`url(#${id}fill)`}
              stroke="none"
            />
            <Path
              d={path}
              stroke={stroke}
              strokeWidth={2}
              strokeLinejoin="round"
              fill="none"
              testID={testID ? `${testID}-line` : undefined}
            />
          </>
        ) : (
          <Circle cx={width / 2} cy={height * (1 - priceAt(line, 0.5))} r={3} fill={stroke} />
        )}
        {volume ? (
          <Path
            d={volume}
            stroke={palette.textTertiary}
            strokeOpacity={0.35}
            strokeWidth={barWidth}
            fill="none"
            testID={testID ? `${testID}-volume` : undefined}
          />
        ) : null}
      </G>
      {x !== null ? (
        <>
          <Line
            x1={x}
            x2={x}
            y1={0}
            y2={height}
            stroke={palette.cursor}
            strokeDasharray="4 4"
            strokeWidth={1}
          />
          <Circle
            cx={x}
            cy={height * (1 - priceAt(line, x / width))}
            r={4}
            fill={stroke}
            stroke={palette.surface}
            strokeWidth={2}
            testID={testID ? `${testID}-dot` : undefined}
          />
        </>
      ) : null}
    </Svg>
  );
}

export function PricePlot({
  active,
  onChange,
  scale,
  height,
  label,
  valueText,
  rose,
  testID,
}: PricePlotProps) {
  const [width, setWidth] = useState(0);
  const measure = useBorderBoxSize(({ width: w }) => setWidth(w));
  const [labelWidth, setLabelWidth] = useState(0);
  const palette = useChartCardPalette();
  const count = scale.line.length;
  const box = { left: 0, right: width, top: 0, bottom: height };
  const x = active === null ? width / 2 : pointX(active, count, box);
  const inset = Math.min(width, labelWidth) / 2;
  const translateX = Math.min(width - inset, Math.max(inset, x)) - width / 2;
  return (
    <View
      {...measure}
      testID={testID}
      style={{ paddingTop: PRICE_LABEL_ROOM, width: '100%', height: height + PRICE_LABEL_ROOM }}
    >
      {width > 0 ? (
        <>
          <View pointerEvents="none" aria-hidden>
            <PriceTrace {...{ width, height, scale, rose, active, testID }} />
          </View>
          {active !== null ? (
            // Contain the first frame of an unmeasured label. On RTL web a
            // left-edge overflow scrolls the whole page under the finger.
            <View
              aria-hidden
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 4,
                width: '100%',
                overflow: 'hidden',
                alignItems: 'center',
              }}
            >
              <Text
                variant="caption-1-medium"
                numberOfLines={1}
                testID={testID ? `${testID}-value` : undefined}
                onLayout={(event) => setLabelWidth(event.nativeEvent.layout.width)}
                style={{
                  maxWidth: '100%',
                  fontVariant: ['tabular-nums'],
                  color: palette.textSecondary,
                  transform: [{ translateX }],
                }}
              >
                {valueText}
              </Text>
            </View>
          ) : null}
          <PlotScrubber
            box={box}
            active={active}
            count={count}
            onChange={onChange}
            label={label}
            valueText={valueText}
            testID={testID ? `${testID}-surface` : undefined}
          />
        </>
      ) : null}
    </View>
  );
}
