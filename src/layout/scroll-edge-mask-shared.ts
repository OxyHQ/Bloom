import type { ViewProps } from 'react-native';

export const SCROLL_EDGE_FADE_WIDTH = 24;

export interface ScrollEdgeMaskProps extends ViewProps {
  start?: boolean;
  end?: boolean;
  /** Width of each enabled edge in layout pixels. Defaults to 24. */
  fadeWidth?: number;
}

export function scrollEdgeFadeWidth(width = SCROLL_EDGE_FADE_WIDTH) {
  return Number.isFinite(width) ? Math.max(0, width) : SCROLL_EDGE_FADE_WIDTH;
}
