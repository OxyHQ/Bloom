/** Adapted from expo-glass-tabs v0.1.1 (MIT © 2026 David Mokos). */
import { BlurView } from 'expo-blur';
import { useMemo } from 'react';
import {
  PixelRatio,
  Platform,
  requireNativeComponent,
  StyleSheet,
  UIManager,
  View,
  type ViewProps,
} from 'react-native';

import { useSurfaceFill } from '../styles/surface-levels';
import { useReducedTransparency } from '../theme/reduced-transparency';
import { useTheme } from '../theme/use-theme';
import { androidBlurTint, clampBackdropNumber } from '../overlay/backdrop-paint';
import { buildTailGradient, LAYER_HEIGHTS } from './shared';
import type { ProgressiveBlurProps } from './types';

type MaskProps = ViewProps & { fromBottom: boolean };
type EffectProps = MaskProps & { dark: boolean; strength: number };

function optionalView<Props extends ViewProps>(name: string) {
  return UIManager?.hasViewManagerConfig?.(name) ? requireNativeComponent<Props>(name) : undefined;
}

const AndroidMask =
  Platform.OS === 'android' && Number(Platform.Version) >= 31
    ? optionalView<MaskProps>('BloomProgressiveBlurMaskV1')
    : undefined;
const AppleEffect =
  Platform.OS === 'ios' ? optionalView<EffectProps>('BloomProgressiveBlurV1') : undefined;

export function ProgressiveBlur({
  style,
  intensity = 5,
  direction = 'top',
  blurTarget,
  ...rest
}: ProgressiveBlurProps) {
  const { isDark } = useTheme();
  const surfaceFill = useSurfaceFill();
  const reduced = useReducedTransparency();
  const tint = isDark ? 'dark' : 'light';
  const fromBottom = direction === 'bottom';
  const level = clampBackdropNumber(intensity, 5, 100);
  // Accumulated opacity of the original layers at the anchored edge, applied to one effect.
  const strength = 100 * (1 - (1 - level / 100) ** LAYER_HEIGHTS.length);
  const tail = useMemo(
    () => ({ experimental_backgroundImage: buildTailGradient(surfaceFill, direction) }),
    [surfaceFill, direction],
  );
  const paint = !reduced && level > 0;
  const fallback = useMemo(() => {
    const stops = [];
    for (let i = LAYER_HEIGHTS.length - 1; i >= 0; i--) {
      const color = androidBlurTint(tint, level, i + 1);
      stops.push(`${color} ${LAYER_HEIGHTS[i + 1] ?? '0%'}`, `${color} ${LAYER_HEIGHTS[i]}`);
    }
    return {
      experimental_backgroundImage: `linear-gradient(to ${fromBottom ? 'top' : 'bottom'}, ${stops.join(', ')})`,
    };
  }, [fromBottom, level, tint]);

  return (
    <View {...rest} style={[styles.root, style]}>
      {paint && AndroidMask && blurTarget ? (
        <AndroidMask style={StyleSheet.absoluteFill} fromBottom={fromBottom}>
          <BlurView
            style={StyleSheet.absoluteFill}
            blurTarget={blurTarget}
            blurMethod="dimezisBlurViewSdk31Plus"
            intensity={strength}
            blurReductionFactor={2 / PixelRatio.get()}
            tint={tint}
          />
        </AndroidMask>
      ) : paint && AppleEffect ? (
        <AppleEffect
          style={StyleSheet.absoluteFill}
          strength={strength}
          dark={isDark}
          fromBottom={fromBottom}
        />
      ) : paint && Platform.OS === 'ios' ? (
        // Older installed apps may not have the native masked effect yet.
        LAYER_HEIGHTS.map((height) => (
          <BlurView
            key={height}
            tint={tint}
            intensity={level}
            style={[styles.layer, fromBottom ? styles.bottom : styles.top, { height }]}
          />
        ))
      ) : (
        <View style={[StyleSheet.absoluteFill, fallback]} />
      )}
      <View style={[StyleSheet.absoluteFill, tail]} />
    </View>
  );
}

ProgressiveBlur.displayName = 'ProgressiveBlur';
const styles = StyleSheet.create({
  root: { pointerEvents: 'none' },
  layer: { position: 'absolute', left: 0, right: 0 },
  top: { top: 0 },
  bottom: { bottom: 0 },
});
