import { memo, useMemo } from 'react';
import { View } from 'react-native';
import { TypingWave } from './TypingWave';

import { useTheme } from '../theme/use-theme';
import { Text } from '../typography';
import { resolveChatIndicatorPaint } from './shared';
import type { TypingDotsProps } from './types';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

/**
 * Three dots bouncing — someone is writing.
 *
 * Each dot lifts by 55% of its own diameter and fades from 0.45 to 1 over
 * 900ms, staggered 150ms apart, so the group reads as a wave rather than a
 * blink. Under reduced motion the dots stand still — fully opaque, since there
 * is no movement left to explain a faint one: the row still says "typing", it
 * just stops moving.
 *
 * Accessibility: with a `label` the whole thing is one `img` named by it
 * ("Ana is typing…"), and the drawn text is hidden so the name is not read
 * twice. WITHOUT a label it is decorative and hidden outright — three bouncing
 * dots have nothing to announce, and a live region that says nothing is worse
 * than silence.
 */

function TypingDotsComponent({
  size = 6,
  color,
  label,
  labelStyle,
  style,
  testID,
}: TypingDotsProps) {
  const theme = useTheme();
  const paint = useMemo(() => resolveChatIndicatorPaint(theme), [theme]);
  const reducedMotion = usePrefersReducedMotion();
  const animate = !reducedMotion;
  const dotColor = color ?? paint.textMuted;
  const named = label != null && label !== '';

  return (
    <View
      accessible={named}
      aria-hidden={named ? undefined : true}
      accessibilityElementsHidden={!named}
      importantForAccessibility={named ? 'yes' : 'no-hide-descendants'}
      role={named ? 'img' : undefined}
      accessibilityLabel={named ? label : undefined}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: Math.max(4, Math.round(size * 0.9)) },
        style,
      ]}
      testID={testID}
    >
      <TypingWave size={size} color={dotColor} animate={animate} />
      {named ? (
        <Text
          variant="caption-1-regular"
          importantForAccessibility="no"
          accessibilityElementsHidden
          aria-hidden
          numberOfLines={1}
          style={[{ color: paint.textMuted }, labelStyle]}
        >
          {label}
        </Text>
      ) : null}
    </View>
  );
}

export const TypingDots = memo(TypingDotsComponent);
TypingDots.displayName = 'TypingDots';
