import { useEffect } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { ScrollEdgeMask } from '../../layout/ScrollEdgeMask';
import { InertEdgeViewport } from '../../layout/ScrollViewport';
import { IS_WEB } from '../../styles/platform';
import { Text } from '../../typography/Typography';
import { FADE, FOCUS } from './motion';
import type { CaptionProps } from './types';

const AnimatedView = Animated.createAnimatedComponent(View);
const styles = StyleSheet.create({
  clip: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderRadius: 999,
  },
  layer: { position: 'absolute', justifyContent: 'center' },
  soft: { textShadowRadius: 2, textShadowOffset: { width: 0, height: 0 } },
});

export function Caption({
  text,
  color,
  variant,
  maxScale,
  natural,
  height,
  route,
  rtl,
  reveal,
  leaving,
}: CaptionProps) {
  const { from, travel, edgeWidth } = route;
  const focus = useSharedValue(reveal ? 0 : 1);
  const position = useSharedValue(from);
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = leaving ? withTiming(0, { duration: FADE, easing: Easing.in(Easing.quad) }) : 1;
  }, [leaving, opacity]);
  useEffect(() => {
    focus.value = reveal
      ? withTiming(1, { duration: FOCUS, easing: Easing.bezier(0.3, 0, 0.38, 1) })
      : 1;
    position.value = from;
    if (travel)
      position.value = withDelay(
        1300,
        withTiming(-from, { duration: travel, easing: Easing.linear }),
      );
  }, [focus, position, reveal, from, travel]);
  const layer = useAnimatedStyle(
    () => ({
      opacity: opacity.value,
      transform: [{ translateX: position.value }],
    }),
    IS_WEB ? [opacity, position] : undefined,
  );
  const soft = useAnimatedStyle(
    () => ({
      opacity: interpolate(focus.value, [0, 0.17, 0.68, 1], [0, 0.55, 0.22, 0]),
    }),
    IS_WEB ? [focus] : undefined,
  );
  const clip = useAnimatedStyle(
    () => ({ width: (natural + 2) * focus.value }),
    IS_WEB ? [natural, focus] : undefined,
  );
  const line = { width: natural + 2, color };
  const props = { numberOfLines: 1, variant, maxFontSizeMultiplier: maxScale };
  const lineLayer = (
    <AnimatedView style={[{ width: natural + 2, height, justifyContent: 'center' }, layer]}>
      {reveal && (
        <AnimatedView style={[styles.layer, soft]}>
          <Text {...props} style={[line, styles.soft, { textShadowColor: color }]}>
            {text}
          </Text>
        </AnimatedView>
      )}
      <AnimatedView
        style={[{ overflow: 'hidden', alignItems: rtl ? 'flex-end' : 'flex-start' }, clip]}
      >
        <Text {...props} style={line}>
          {text}
        </Text>
      </AnimatedView>
    </AnimatedView>
  );
  let content = lineLayer;
  if (edgeWidth) {
    content =
      Platform.OS === 'android' ? (
        <InertEdgeViewport width={edgeWidth}>{lineLayer}</InertEdgeViewport>
      ) : (
        <ScrollEdgeMask start end edgeWidth={edgeWidth} style={styles.clip}>
          {lineLayer}
        </ScrollEdgeMask>
      );
  }
  return (
    <View
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={styles.clip}
    >
      {content}
    </View>
  );
}
