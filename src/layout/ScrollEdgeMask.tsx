import { View } from 'react-native';
import type { WebCssStyle } from '../styles/web-view-style';
import { scrollEdgeFadeWidth, type ScrollEdgeMaskProps } from './scroll-edge-mask-shared';

/** Fade the scrolled content itself on a material or translucent backing. */
export function ScrollEdgeMask({ start, end, fadeWidth, style, ...props }: ScrollEdgeMaskProps) {
  const w = scrollEdgeFadeWidth(fadeWidth);
  const mask =
    w && (start || end)
      ? `linear-gradient(to right, ${start ? `transparent, black ${w}px` : 'black'}, ${end ? `black calc(100% - ${w}px), transparent` : 'black'})`
      : undefined;
  const fade: WebCssStyle | undefined = mask
    ? { maskImage: mask, WebkitMaskImage: mask }
    : undefined;
  return <View {...props} style={[style, fade]} />;
}
