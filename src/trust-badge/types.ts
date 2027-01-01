import type { StyleProp, ViewStyle } from 'react-native';

import type { BloomSize } from '../appearance';

export interface TrustBadgeProps {
  /**
   * The account's trust score as a percentage, computed by Oxy. Any
   * number is accepted: it is clamped to 0..100 and a non-finite value reads
   * as 0. Score 0 renders nothing; the colour runs from grey at 1 to the
   * verified blue at 100.
   */
  score: number;
  /** Use gold only for an eligible account at a score of exactly 100. */
  variant?: 'standard' | 'gold';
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
  /** Replaces the localised "Trust level N of 100" name. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
