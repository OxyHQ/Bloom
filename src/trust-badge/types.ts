import type { StyleProp, ViewStyle } from 'react-native';

import type { BloomSize } from '../appearance';

/** An account's reputation level: 0 draws nothing, 1 the quietest mark, 4 the strongest. */
export type TrustLevel = 0 | 1 | 2 | 3 | 4;

export interface TrustBadgeProps {
  /**
   * The account's reputation level. Any number is accepted: it is rounded and
   * clamped to 0..4, and a non-finite value reads as 0. Level 0 renders nothing.
   */
  level: TrustLevel | number;
  /**
   * `xs` 14, `sm` 16, `md` 18 (default), `lg` 22 points. Follows the nearest
   * `BloomScope` when not set.
   */
  size?: BloomSize;
  /**
   * Opts IN to being a control: the mark becomes a pressable `button`. Absent,
   * it is an inert, labelled image that cannot swallow a row's tap.
   */
  onPress?: () => void;
  /** Replaces the localised "Trust level N of 4" name. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
