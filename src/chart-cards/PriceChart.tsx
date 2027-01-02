import { useEffect, useMemo, useRef } from 'react';
import { View } from 'react-native';
import { Button } from '../button';
import { useControllableState } from '../hooks/use-controllable-state';
import { useHapticFeedback } from '../hooks/use-haptics';
import { useMessages } from '../locale/messages';
import { Box, Region } from '../skeleton';
import { space } from '../styles/tokens';
import { Text } from '../typography';
import { CHART_CARDS_MESSAGES } from './messages';
import { PRICE_LABEL_ROOM, PricePlot } from './PricePlot';
import { priceChartRose, priceChartScale } from './price-geometry';
import { formatNumber } from './primitives/format';
import { useActiveIndex } from './primitives/use-active-index';
import { useChartCardPalette } from './primitives/use-chart-palette';
import type { PriceChartProps } from './types';

const DEFAULT_HEIGHT = 168;

/** Full-width, axis-free plot for a host that already displays a price. */
export function PriceChart({
  points,
  previousClose,
  ranges,
  range,
  onRangeChange,
  format,
  activeIndex,
  onActiveIndexChange,
  height = DEFAULT_HEIGHT,
  accessibilityLabel,
  rangesLabel,
  loading,
  emptyLabel,
  style,
  testID,
}: PriceChartProps) {
  const { locale, messages } = useMessages(CHART_CARDS_MESSAGES);
  const palette = useChartCardPalette();
  const haptics = useHapticFeedback();
  const scale = useMemo(
    () =>
      priceChartScale(points, Number.isFinite(previousClose) ? previousClose : points[0]?.value),
    [points, previousClose],
  );
  const count = scale.line.length;
  const [selection, setActive] = useActiveIndex(count, activeIndex, (index) => {
    if (index !== null) haptics.selection();
    onActiveIndexChange?.(index);
  });
  const active = Number.isInteger(selection) ? selection : null;
  const [selected, setRange] = useControllableState<string>({
    value: range,
    defaultValue: ranges?.[0]?.id ?? '',
    onChange: onRangeChange,
  });
  const previousRange = useRef(selected);
  useEffect(() => {
    // Forget an index that fell off a shortened series, even if it later grows again.
    if (previousRange.current !== selected || active === null) setActive(null);
    previousRange.current = selected;
  }, [selected, active, setActive]);
  const plotHeight = Number.isFinite(height) && height > 0 ? height : DEFAULT_HEIGHT;
  const point = points[active ?? count - 1];
  const valueText = point
    ? `${format ? format(point.value) : formatNumber(point.value, locale)} · ${point.label}`
    : '';
  const plotID = testID ? `${testID}-plot` : undefined;
  return (
    <View testID={testID} style={[{ width: '100%', gap: space.sm }, style]}>
      {point ? (
        <PricePlot
          scale={scale}
          rose={priceChartRose(points, previousClose)}
          height={plotHeight}
          active={active}
          onChange={setActive}
          valueText={valueText}
          label={accessibilityLabel ?? messages.priceChart}
          testID={plotID}
        />
      ) : loading ? (
        <Region testID={testID ? `${testID}-loading` : undefined}>
          <Box width="100%" height={plotHeight + PRICE_LABEL_ROOM} />
        </Region>
      ) : (
        <View
          style={{
            minHeight: plotHeight + PRICE_LABEL_ROOM,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text
            variant="body-regular"
            style={{ color: palette.textSecondary }}
            testID={testID ? `${testID}-empty` : undefined}
          >
            {emptyLabel ?? messages.noPrices}
          </Text>
        </View>
      )}
      {ranges?.length ? (
        <View
          collapsable={false}
          role="group"
          accessibilityLabel={rangesLabel ?? messages.changePeriod}
          testID={testID ? `${testID}-range` : undefined}
          style={{ flexDirection: 'row', flexWrap: 'wrap', width: '100%' }}
        >
          {ranges.map(({ id, label }) => (
            <Button
              key={id}
              size="sm"
              tone="neutral"
              appearance={id === selected ? 'subtle' : 'plain'}
              pressed={id === selected}
              pressedAppearance="rest"
              grow
              style={{ flexGrow: 1 }}
              testID={testID ? `${testID}-range-${id}` : undefined}
              onPress={() => {
                setActive(null);
                setRange(id);
              }}
            >
              {label}
            </Button>
          ))}
        </View>
      ) : null}
    </View>
  );
}
