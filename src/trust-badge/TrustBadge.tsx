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
import { RiVerifiedBadgeLine } from '../icons/remix/RiVerifiedBadgeLine';
import { useMessages } from '../locale/messages';
import { useTheme } from '../theme/use-theme';
import { TRUST_BADGE_MESSAGES } from './messages';
import { clampTrustLevel, TRUST_BADGE_SIZE, TRUST_MAX_LEVEL, trustBadgeColor } from './shared';
import type { TrustBadgeProps } from './types';

/** Share of the mark's side the seal takes; the rest is room for the level 4 ring. */
const SEAL_SHARE = 0.84;
const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 };

const styles = StyleSheet.create({
  box: { alignItems: 'center', justifyContent: 'center' },
  layer: { position: 'absolute' },
  faint: { position: 'absolute', opacity: 0.3 },
});

/**
 * The check-seal next to a person's name, tinted by the account's reputation
 * level (1 grey to 4 the verified blue). Level 0 renders nothing.
 *
 * Colour is never the only signal. Shape steps with the level too:
 *
 *   1  outlined seal
 *   2  outlined seal over a pale fill
 *   3  solid seal
 *   4  solid seal inside a ring
 *
 * and the accessible name says "Trust level N of 4" in the resolved locale.
 *
 * INERT BY DEFAULT: a labelled image that cannot take a tap. Hand it `onPress`
 * to make it a `button`; it then keeps its tap from the row around it.
 */
function TrustBadgeComponent({
  level: levelProp,
  size: sizeProp,
  onPress,
  accessibilityLabel,
  style,
  testID,
}: TrustBadgeProps) {
  const level = clampTrustLevel(levelProp);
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

  if (level === 0) return null;

  const side = TRUST_BADGE_SIZE[size];
  const seal = Math.round(side * SEAL_SHARE);
  const color = trustBadgeColor(level, theme);
  const label = accessibilityLabel ?? messages.level(level, TRUST_MAX_LEVEL);
  const solid = level >= 3;
  const Seal = solid ? RiVerifiedBadgeFill : RiVerifiedBadgeLine;
  const boxStyle: ViewStyle = { width: side, height: side };

  const mark = (
    <>
      {level === 2 ? (
        <RiVerifiedBadgeFill width={seal} height={seal} fill={color} style={styles.faint} />
      ) : null}
      <Seal
        width={seal}
        height={seal}
        fill={color}
        style={level === 2 ? styles.layer : undefined}
      />
      {level === TRUST_MAX_LEVEL ? (
        <View
          pointerEvents="none"
          style={[
            styles.layer,
            {
              width: side,
              height: side,
              borderRadius: side / 2,
              borderWidth: 1,
              borderColor: color,
            },
          ]}
        />
      ) : null}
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
