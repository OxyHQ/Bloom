import React, { memo, useEffect, useId, useLayoutEffect, useMemo, useRef } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';

import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { IS_WEB } from '../styles/platform';
import { useStorySession } from './StoryCollection';
import { useTheme } from '../theme/use-theme';
import { resolveChatIndicatorPaint } from './shared';
import type { StoryRingProps } from './types';

/**
 * The ring around an avatar that says there is a story to open.
 *
 *   unseen   an accent gradient sweep
 *   closeFriends   a success gradient sweep
 *   seen     a quiet neutral hairline
 *   none     no ring, SAME footprint
 *
 * `none` keeping the footprint is the point: a row of avatars where one person
 * has no story must not shift by 8px, and a list that re-lays-out as stories
 * are read is worse than a ring nobody needed.
 *
 * Geometry: the ring is drawn OUTSIDE the avatar, so the component measures
 * `size + 2 * (thickness + gap)`. `children` are centred in a `size` box.
 *
 * A solid ring is a bordered `View`; only the gradient needs `react-native-svg`
 * (which `Avatar` already pulls in). Both platforms draw the same thing.
 *
 * Accessibility: decorative by default — the avatar inside carries the name.
 * With `onPress` it becomes one `button` named by `accessibilityLabel`, which
 * is then required: "Ana's story" is the whole affordance, and the ring itself
 * draws no text to be named by.
 */

function StoryRingComponent({
  state = 'unseen',
  storyId,
  size,
  thickness = 2,
  gap = 2,
  colors,
  children,
  badge,
  onPress,
  accessibilityLabel,
  style,
  testID,
}: StoryRingProps) {
  const theme = useTheme();
  const source = useRef<React.ComponentRef<typeof View>>(null);
  const session = useStorySession();
  const attach = session?.attach;
  useLayoutEffect(() => {
    if (storyId && attach && source.current) return attach({ id: storyId, view: source.current });
  }, [attach, storyId]);
  const opening = !!storyId && session?.awaiting === storyId;

  const paint = useMemo(() => resolveChatIndicatorPaint(theme), [theme]);
  const gradientId = `bloom-story-ring-${useId().replace(/:/g, '')}`;

  const outer = size + 2 * (thickness + gap);
  const ringColors = useMemo<string[]>(() => {
    if (colors) return Array.isArray(colors) ? colors : [colors];
    if (state === 'closeFriends') return [...paint.ringCloseFriends];
    return state === 'unseen' ? [...paint.ringUnseen] : [paint.ringSeen];
  }, [colors, state, paint]);
  const gradient = ringColors.length >= 2;

  const stroke =
    opening || gradient ? (
      <RingStroke
        colors={gradient ? ringColors : paint.ringUnseen}
        outer={outer}
        thickness={opening ? Math.max(2, thickness) : thickness}
        gradientId={gradientId}
        opening={opening}
      />
    ) : null;
  const ring =
    state === 'none' ? null : opening ? (
      <OpeningRing outer={outer} testID={testID ? `${testID}-loading` : undefined}>
        {stroke}
      </OpeningRing>
    ) : gradient ? (
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0 }}>
        {stroke}
      </View>
    ) : (
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          width: outer,
          height: outer,
          borderRadius: outer / 2,
          borderWidth: thickness,
          borderColor: ringColors[0],
        }}
      />
    );

  const body = (
    <View
      ref={source}
      collapsable={storyId ? false : undefined}
      style={[
        { width: outer, height: outer, alignItems: 'center', justifyContent: 'center' },
        style,
      ]}
      testID={onPress ? undefined : testID}
    >
      {ring}
      <View style={{ width: size, height: size }}>{children}</View>
      {badge ? (
        <View style={{ position: 'absolute', insetInlineEnd: 0, bottom: 0 }}>{badge}</View>
      ) : null}
    </View>
  );

  if (!onPress) return body;

  return (
    <Pressable
      role="button"
      accessibilityState={opening ? { busy: true } : undefined}
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      testID={testID}
      style={{ width: outer, height: outer }}
    >
      {body}
    </Pressable>
  );
}

/** Mount a clock only for the ring the reader selected. Rotate the stroke,
 * never the portrait, badge, caption or the hit target. */
function OpeningRing({
  outer,
  children,
  testID,
}: {
  outer: number;
  children: React.ReactNode;
  testID?: string;
}) {
  const reduced = usePrefersReducedMotion();
  const turn = useSharedValue(0);
  useEffect(() => {
    turn.value = 0;
    if (!reduced)
      turn.value = withRepeat(withTiming(360, { duration: 900, easing: Easing.linear }), -1, false);
    return () => cancelAnimation(turn);
  }, [turn, reduced]);
  const motion = useAnimatedStyle(
    () => ({
      transform: [{ rotate: `${turn.value}deg` }],
    }),
    IS_WEB ? [turn] : undefined,
  );
  return (
    <Animated.View
      pointerEvents="none"
      testID={testID}
      style={[{ position: 'absolute', top: 0, left: 0, width: outer, height: outer }, motion]}
    >
      {children}
    </Animated.View>
  );
}
function RingStroke({
  outer,
  thickness,
  colors,
  gradientId,
  opening,
}: {
  outer: number;
  thickness: number;
  colors: readonly string[];
  gradientId: string;
  opening: boolean;
}) {
  const diameter = outer - thickness;
  const length = Math.PI * diameter;
  return (
    <Svg width={outer} height={outer} viewBox={`0 0 ${outer} ${outer}`}>
      <Defs>
        <LinearGradient id={gradientId} x1="0%" y1="100%" x2="100%" y2="0%">
          {colors.map((color, index) => (
            <Stop
              key={`${gradientId}-${index}`}
              offset={index / (colors.length - 1)}
              stopColor={color}
            />
          ))}
        </LinearGradient>
      </Defs>
      <Circle
        cx={outer / 2}
        cy={outer / 2}
        r={diameter / 2}
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth={thickness}
        strokeLinecap="round"
        strokeDasharray={opening ? [length * 0.4, length * 0.1] : undefined}
      />
    </Svg>
  );
}

export const StoryRing = memo(StoryRingComponent);
StoryRing.displayName = 'StoryRing';
