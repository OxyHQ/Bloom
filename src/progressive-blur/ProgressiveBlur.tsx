import {
  PixelRatio,
  Platform,
  requireNativeComponent,
  StyleSheet,
  UIManager,
  View,
  type ViewProps,
} from 'react-native';
import { useScreenChromeUnderlay } from '../blur/blur-target';
import { clampBackdropNumber } from '../overlay/backdrop-paint';
import { useSiblingLensTargetId } from '../surface/use-sibling-lens-target';
import { useReducedTransparency } from '../theme/reduced-transparency';
import { useTheme } from '../theme/use-theme';
import { appleReadingKey } from './apple-reading';
import { AndroidSiblingBlur } from './android-sibling';
import { DEFAULT_EDGE_INTENSITY, WEB_BLUR_PER_INTENSITY } from './shared';
import type { ProgressiveBlurProps } from './types';

type EffectProps = ViewProps & { strength: number; fromBottom: boolean; readingKey?: string };
const appleName = 'BloomProgressiveBlurV1';
const NativeAppleEffect =
  Platform.OS === 'ios' && UIManager?.hasViewManagerConfig?.(appleName)
    ? requireNativeComponent<EffectProps & { dark: boolean }>(appleName)
    : undefined;

function AppleEffect(props: EffectProps) {
  const { isDark } = useTheme();
  return NativeAppleEffect ? <NativeAppleEffect {...props} dark={isDark} /> : null;
}

/** One masked sample of the scene. An unavailable or disabled effect leaves its pixels alone. */
export function ProgressiveBlur({
  style,
  intensity = DEFAULT_EDGE_INTENSITY,
  direction = 'top',
  blurTarget,
  ...rest
}: ProgressiveBlurProps) {
  const reduced = useReducedTransparency();
  const fromBottom = direction === 'bottom';
  const level = clampBackdropNumber(intensity, DEFAULT_EDGE_INTENSITY, 100);
  const sourceId = useSiblingLensTargetId(blurTarget);
  const underlayId = useSiblingLensTargetId(useScreenChromeUnderlay());
  return (
    <View {...rest} pointerEvents="none" style={style}>
      {!reduced && level > 0 && AndroidSiblingBlur && (sourceId != null || underlayId != null) ? (
        <AndroidSiblingBlur
          style={StyleSheet.absoluteFill}
          fromBottom={fromBottom}
          sourceId={sourceId}
          underlayId={underlayId}
          radiusPx={level * WEB_BLUR_PER_INTENSITY * PixelRatio.get()}
        />
      ) : !reduced && level > 0 && NativeAppleEffect ? (
        <AppleEffect
          readingKey={appleReadingKey(blurTarget)}
          style={StyleSheet.absoluteFill}
          strength={100 * (1 - (1 - level / 100) ** 10)}
          fromBottom={fromBottom}
        />
      ) : null}
    </View>
  );
}
ProgressiveBlur.displayName = 'ProgressiveBlur';
