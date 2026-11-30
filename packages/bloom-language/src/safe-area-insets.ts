/**
 * `@Environment(\.safeAreaInsets)`: the device's safe-area insets as a view is drawn, the
 * standard library's `EdgeInsets`. Read from `react-native-safe-area-context` (none outside a
 * `SafeAreaProvider`): `leading` is the left inset and `trailing` the right one. The same object
 * while they hold, so a view that reads it draws again only when they change.
 */
import { use, useMemo } from 'react';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

/** `@Environment(\.safeAreaInsets)`'s value. */
export interface SafeAreaEdgeInsets {
  readonly top: number;
  readonly leading: number;
  readonly bottom: number;
  readonly trailing: number;
}

const NONE = { top: 0, left: 0, bottom: 0, right: 0 };

export function useSafeAreaEdgeInsets(): SafeAreaEdgeInsets {
  const { top, left, bottom, right } = use(SafeAreaInsetsContext) ?? NONE;
  return useMemo(
    () => ({ top, leading: left, bottom, trailing: right }),
    [top, left, bottom, right],
  );
}
