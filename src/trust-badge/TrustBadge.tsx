import { memo, useCallback } from 'react';
import {
  Pressable,
  StyleSheet,
  View,
  type GestureResponderEvent,
  type ViewStyle,
} from 'react-native';

import { useBloomAppearance } from '../appearance';
import { RiVerifiedBadgeFill } from '../icons/remix/RiVerifiedBadgeFill';
import { useMessages } from '../locale/messages';
import { useTheme } from '../theme/use-theme';
import { TRUST_BADGE_MESSAGES } from './messages';
import { clampTrustScore, TRUST_BADGE_SIZE, TRUST_MAX_SCORE, trustBadgeColor } from './shared';
import type { TrustBadgeProps } from './types';

/** Share of the mark's side the seal takes; the rest is room for the ring. */
const SEAL_SHARE = 0.84;
const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute' },
});

/**
 * The check-seal next to a person's name, tinted by the account's reputation
 * score (0..100, computed by Oxy): grey at 1, blending smoothly to the
 * verified blue at 100. Score 0 renders nothing. The shape is the same at every
 * score, a solid seal inside a ring, and the accessible name says
 * "Trust level N of 100" in the resolved locale.
 *
 * INERT BY DEFAULT: a labelled image that cannot take a tap. Hand it `onPress`
 * to make it a `button`; it then keeps its tap from the row around it.
 */
function TrustBadgeComponent({
  score: scoreProp,
  size: sizeProp,
  onPress,
  accessibilityLabel,
  style,
  testID,
}: TrustBadgeProps) {
  const score = clampTrustScore(scoreProp);
  const theme = useTheme();
  const { size } = useBloomAppearance({ size: sizeProp }, { size: 'md', tone: 'neutral' });
  const { messages } = useMessages(TRUST_BADGE_MESSAGES);

  const handlePress = useCallback(
    (event?: GestureResponderEvent) => {
      event?.stopPropagation?.();
      onPress?.();
    },
    [onPress],
  );

  if (score === 0) return null;

  const side = TRUST_BADGE_SIZE[size];
  const seal = Math.round(side * SEAL_SHARE);
  const color = trustBadgeColor(score, theme);
  const label = accessibilityLabel ?? messages.score(Math.round(score), TRUST_MAX_SCORE);
  const boxStyle: ViewStyle = { width: side, height: side };

  const mark = (
    <>
      <RiVerifiedBadgeFill width={seal} height={seal} fill={color} />
      <View
        pointerEvents="none"
        style={[
          styles.ring,
          {
            width: side,
            height: side,
            borderRadius: side / 2,
            borderWidth: 1,
            borderColor: color,
          },
        ]}
      />
    </>
  );

  if (!onPress) {
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel={label}
        style={[styles.box, boxStyle, style]}
        testID={testID}
      >
        {mark}
      </View>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={HIT_SLOP}
      onPress={handlePress}
      style={[styles.box, boxStyle, style]}
      testID={testID}
    >
      {mark}
    </Pressable>
  );
}

export const TrustBadge = memo(TrustBadgeComponent);
TrustBadge.displayName = 'TrustBadge';
