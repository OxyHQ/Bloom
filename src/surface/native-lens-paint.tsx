import { useMemo, type ComponentType } from 'react';
import { Platform, StyleSheet, type ViewProps, type ViewStyle } from 'react-native';
import { useScreenChromeUnderlay } from '../blur/blur-target';
import { LENS_FROST } from '../floating/lens/lens-frost';
import { parseRgba } from '../theme/color-utils';
import { useSurfaceFill } from '../styles/surface-levels';
import { getLensExpo } from '../lens/expo';
import { getAppleLens } from './apple-lens';
import { type ScreenLensTarget, useSiblingLensTargetId } from './use-sibling-lens-target';
import { translucentTint } from './shared';

interface AndroidPaintProps extends ViewProps {
  backdrop: string;
  backdropTargetId?: number;
  backdropUnderlayId?: number;
  cornerRadius: number;
  corners?: readonly number[];
  colorScheme: 'light' | 'dark';
  triggerConfig: {
    tintColor?: string;
    tintOpacity?: number;
    blur: number;
    shine: number;
    rim: number;
  };
}

let androidView: ComponentType<AndroidPaintProps> | null | undefined;
function getAndroidPaint() {
  if (Platform.OS !== 'android' || Number(Platform.Version) < 33) return null;
  if (androidView !== undefined) return androidView;
  try {
    const expo = getLensExpo();
    androidView = expo?.requireOptionalNativeModule?.('BloomLensSurface')
      ? expo.requireNativeView<AndroidPaintProps>('BloomLensSurface')
      : null;
  } catch {
    androidView = null;
  }
  return androidView;
}

export function hasNativeLensPaint(): boolean {
  return getAndroidPaint() !== null || (Platform.OS === 'ios' && getAppleLens() !== null);
}

interface PaintProps {
  geometry: ViewStyle;
  body: string;
  dark: boolean;
  rim: boolean;
  sheen: boolean;
  floating: boolean;
  siblingTarget?: ScreenLensTarget;
}

/** A decorative child of the existing Yoga surface. It owns neither input nor layout. */
export function NativeLensPaint(props: PaintProps) {
  const AppleView = Platform.OS === 'ios' ? getAppleLens()?.GlassView : null;
  if (AppleView) {
    return (
      <AppleView
        accessible={false}
        accessibilityElementsHidden
        pointerEvents="none"
        glassEffectStyle="regular"
        colorScheme={props.dark ? 'dark' : 'light'}
        tintColor={props.body === 'transparent' ? undefined : translucentTint(props.body)}
        style={[
          StyleSheet.absoluteFill,
          {
            borderRadius: props.geometry.borderRadius,
            borderTopLeftRadius: props.geometry.borderTopLeftRadius,
            borderTopRightRadius: props.geometry.borderTopRightRadius,
            borderBottomLeftRadius: props.geometry.borderBottomLeftRadius,
            borderBottomRightRadius: props.geometry.borderBottomRightRadius,
            borderCurve: props.geometry.borderCurve,
          },
        ]}
      />
    );
  }
  const AndroidView = getAndroidPaint();
  return AndroidView ? <AndroidLensPaint {...props} NativeView={AndroidView} /> : null;
}

function AndroidLensPaint({
  geometry,
  body,
  dark,
  rim,
  sheen,
  floating,
  NativeView,
  siblingTarget,
}: PaintProps & { NativeView: ComponentType<AndroidPaintProps> }) {
  const backdrop = useSurfaceFill();
  const targetId = useSiblingLensTargetId(siblingTarget);
  const underlay = useScreenChromeUnderlay();
  const underlayId = useSiblingLensTargetId(siblingTarget ? underlay : undefined);
  const config = useMemo(() => {
    const color = parseRgba(translucentTint(body));
    return {
      ...(color && color.a > 0
        ? {
            tintColor: `rgb(${color.r}, ${color.g}, ${color.b})`,
            tintOpacity: color.a,
          }
        : {}),
      blur: floating ? LENS_FROST.panel : LENS_FROST.control,
      rim: rim ? 1 : 0,
      shine: sheen ? 1 : 0,
    };
  }, [body, floating, rim, sheen]);
  const radius = typeof geometry.borderRadius === 'number' ? geometry.borderRadius : 0;
  const corners = [
    geometry.borderTopLeftRadius,
    geometry.borderTopRightRadius,
    geometry.borderBottomLeftRadius,
    geometry.borderBottomRightRadius,
  ];
  return (
    <NativeView
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      backdrop={backdrop}
      backdropTargetId={targetId}
      backdropUnderlayId={underlayId}
      colorScheme={dark ? 'dark' : 'light'}
      cornerRadius={radius}
      corners={
        corners.some((value) => typeof value === 'number' && value !== radius)
          ? corners.map((value) => (typeof value === 'number' ? value : radius))
          : undefined
      }
      triggerConfig={config}
      style={StyleSheet.absoluteFill}
    />
  );
}
