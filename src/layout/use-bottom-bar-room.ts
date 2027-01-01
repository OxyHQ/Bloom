import { useContext } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { useMeasuredSizeClass } from '../hooks/use-width-class';

export const COMPACT_HEIGHT = 320;

/** Switch the footer and its action layout together at the usable window height. */
export function useBottomBarRoom(widthThresholds: readonly number[] = []) {
  const insets = useContext(SafeAreaInsetsContext);
  const minimum = COMPACT_HEIGHT + (insets?.top ?? 0) + (insets?.bottom ?? 0);
  // An unmeasured window (SSR or a hidden web view) has no size yet.
  const { width, height } = useMeasuredSizeClass(widthThresholds, [1, minimum]);
  return { width, short: height > 0 && height < minimum };
}
