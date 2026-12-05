import { useInsertionEffect } from 'react';
import { adoptStyleSheet } from '../styles/adopt-style-sheet';
import { readingEdgeStyles } from '../design-tokens/progressive-edge';
import { View } from 'react-native';
import { useReducedTransparency } from '../theme/reduced-transparency';
import type { WebCssStyle } from '../styles/web-view-style';
import { buildMaskGradient, DEFAULT_EDGE_INTENSITY, WEB_BLUR_PER_INTENSITY } from './shared';
import type { ProgressiveBlurProps } from './types';

const screenEdge = (side: 'top' | 'bottom') =>
  `[data-bloom-reading-screen]:has(> [data-bloom-reading-slot="${side}"] [data-bloom-optical-edge="${side}"]) > [data-bloom-reading-content]`;
const readingCSS = readingEdgeStyles(screenEdge('top'), screenEdge('bottom'));

/** Reveal the filtered backdrop through an alpha mask. Uniform colours pass through unchanged. */
export function ProgressiveBlur({
  style,
  intensity = DEFAULT_EDGE_INTENSITY,
  direction = 'top',
  blurTarget: _nativeSource,
  ...rest
}: ProgressiveBlurProps) {
  useInsertionEffect(() => {
    adoptStyleSheet('bloom-reading-edge', readingCSS);
  }, []);
  const reduced = useReducedTransparency();
  if (reduced || intensity <= 0) return null;
  const filter = `blur(${Math.min(intensity, 100) * WEB_BLUR_PER_INTENSITY}px)`;
  const mask = buildMaskGradient(direction);
  const effect: WebCssStyle = {
    pointerEvents: 'none',
    backdropFilter: filter,
    WebkitBackdropFilter: filter,
    maskImage: mask,
    WebkitMaskImage: mask,
  };
  return (
    <View {...rest} {...{ dataSet: { bloomOpticalEdge: direction } }} style={[effect, style]} />
  );
}

ProgressiveBlur.displayName = 'ProgressiveBlur';
