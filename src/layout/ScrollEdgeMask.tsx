import { View } from 'react-native';
import type { WebCssStyle } from '../styles/web-view-style';
import { SCROLL_EDGE_FADE_WIDTH, type ScrollEdgeMaskProps } from './ScrollEdgeFade';

/** Fade the scrolled content itself on a material or translucent backing. */
export function ScrollEdgeMask({
  start,
  end,
  edgeWidth: w = SCROLL_EDGE_FADE_WIDTH,
  style,
  ...props
}: ScrollEdgeMaskProps) {
  const mask =
    start || end
      ? `linear-gradient(to right, ${start ? `transparent, black ${w}px` : 'black'}, ${end ? `black calc(100% - ${w}px), transparent` : 'black'})`
      : undefined;
  const fade: WebCssStyle | undefined = mask
    ? { maskImage: mask, WebkitMaskImage: mask }
    : undefined;
  return <View {...props} style={[style, fade]} />;
}
