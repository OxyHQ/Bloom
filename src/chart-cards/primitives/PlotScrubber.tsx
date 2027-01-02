import { StyleSheet, View } from 'react-native';
import { IS_WEB } from '../../styles/platform';
import { nearestPointIndex, type PlotBox } from '../geometry';
import { usePlotPointer } from './use-plot-pointer';

interface PlotScrubberProps {
  box: PlotBox;
  count: number;
  active: number | null;
  onChange: (index: number | null) => void;
  label: string;
  valueText: string;
  testID?: string;
}

/** On entering by keyboard, either arrow first discloses the latest reading. */
export function plotKeyStep(key: string, active: number | null, count: number) {
  if (!count) return undefined;
  const last = count - 1;
  const step = Math.max(1, Math.round(count / 10));
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return active === null ? last : Math.max(0, active - 1);
    case 'ArrowRight':
    case 'ArrowUp':
      return active === null ? last : Math.min(last, active + 1);
    case 'Home':
      return 0;
    case 'End':
      return last;
    case 'PageUp':
      return Math.min(last, (active ?? last) + step);
    case 'PageDown':
      return Math.max(0, (active ?? last) - step);
    case 'Escape':
      return null;
    default:
      return undefined;
  }
}

/** A single adjustable control, independent of the number of SVG samples. */
export function PlotScrubber({
  box,
  count,
  active,
  onChange,
  label,
  valueText,
  testID,
}: PlotScrubberProps) {
  const last = count - 1;
  const now = active ?? last;
  const pointer = usePlotPointer(
    (x) => {
      if (Number.isFinite(x) && box.right > box.left) onChange(nearestPointIndex(x, count, box));
    },
    () => onChange(null),
    true,
  );
  return (
    <View
      {...pointer}
      style={{ ...StyleSheet.absoluteFill, ...(IS_WEB ? { touchAction: 'pan-y' } : null) }}
      testID={testID}
      accessible
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      aria-valuemin={0}
      aria-valuemax={last}
      aria-valuenow={now}
      aria-valuetext={valueText}
      accessibilityActions={[{ name: 'increment' }, { name: 'decrement' }]}
      onAccessibilityAction={({ nativeEvent: { actionName } }) => {
        if (actionName === 'increment') onChange(Math.min(last, now + 1));
        if (actionName === 'decrement') onChange(Math.max(0, now - 1));
      }}
      onAccessibilityEscape={() => onChange(null)}
      tabIndex={0}
      onKeyDown={(event) => {
        const next = plotKeyStep(event.nativeEvent.key, active, count);
        if (next === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        onChange(next);
      }}
    />
  );
}
