import { useCallback, useRef, useState } from 'react';
import {
  View,
  type LayoutChangeEvent,
  type ViewProps,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useIsRtl } from '../hooks/use-is-rtl';
import { IS_WEB } from '../styles/platform';
import { useSurfaceFill } from '../styles/surface-levels';
import { useSvgIdPrefix } from '../styles/svg-id';

/** Pixels from an end within which the strip counts as scrolled to it. */
const EDGE_EPSILON = 2;
export const SCROLL_EDGE_FADE_WIDTH = 24;

export interface ScrollEdgeMaskProps extends ViewProps {
  /** Width of each active alpha ramp. Narrow labels need less than a full strip. */
  edgeWidth?: number;
  start?: boolean;
  end?: boolean;
}

export interface HorizontalScrollEdges {
  /** The browser's scroll origin is the right edge, with negative offsets. */
  webRtl: boolean;
  /** Scroll offset that centres a physical content x, once the strip is measured. */
  offsetForCenter: (x: number) => number | undefined;
  /** More content hides past the leading edge. */
  canScrollStart: boolean;
  /** More content hides past the trailing edge. */
  canScrollEnd: boolean;
  onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
  onLayout: (event: LayoutChangeEvent) => void;
  onContentSizeChange: (width: number, height: number) => void;
}

/**
 * Tracks whether a horizontal scroller has more content past either edge, so a
 * clipped strip can draw a cue. Wire the three handlers onto the `ScrollArea`
 * and render a `ScrollEdgeFade` per side the flags name.
 */
export function useHorizontalScrollEdges(): HorizontalScrollEdges {
  const webRtl = useIsRtl() && IS_WEB;
  const metrics = useRef({ offset: 0, viewport: 0, content: 0 });
  const [edges, setEdges] = useState({ start: false, end: false });

  // A trigger's x is measured from the left of its parent in either direction.
  // Only the browser's scroll origin moves when the document switches to RTL.
  const offsetForCenter = useCallback(
    (x: number) => {
      const { viewport, content } = metrics.current;
      if (viewport <= 0 || (webRtl && content <= 0)) return undefined;
      const centred = x - viewport / 2;
      if (!webRtl) return Math.max(0, centred);
      const range = Math.max(0, content - viewport);
      return Math.min(0, Math.max(0, centred) - range);
    },
    [webRtl],
  );

  const update = useCallback(() => {
    const { offset, viewport, content } = metrics.current;
    const overflow = viewport > 0 && content - viewport > EDGE_EPSILON;
    const next = {
      start: overflow && offset > EDGE_EPSILON,
      end: overflow && offset < content - viewport - EDGE_EPSILON,
    };
    setEdges((prev) => (prev.start === next.start && prev.end === next.end ? prev : next));
  }, []);

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      const { contentOffset, layoutMeasurement, contentSize } = event.nativeEvent;
      metrics.current = {
        offset: webRtl ? -contentOffset.x : contentOffset.x,
        viewport: layoutMeasurement.width,
        // RNW's scrollWidth includes a moving indicator's temporary overshoot.
        // The content box is stable, even if the last scroll event arrives
        // while that animation is still springing into place.
        content:
          IS_WEB && metrics.current.content > 0 ? metrics.current.content : contentSize.width,
      };
      update();
    },
    [update, webRtl],
  );
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      metrics.current.viewport = event.nativeEvent.layout.width;
      update();
    },
    [update],
  );
  const onContentSizeChange = useCallback(
    (width: number) => {
      metrics.current.content = width;
      update();
    },
    [update],
  );

  return {
    webRtl,
    offsetForCenter,
    canScrollStart: edges.start,
    canScrollEnd: edges.end,
    onScroll,
    onLayout,
    onContentSizeChange,
  };
}

/**
 * A fade from the surface behind the scroller to transparent, laid over one of
 * its edges as the "more this way" cue. The colour is the PUBLISHED surface
 * fill, so it matches a page, a card or a dialog without the caller naming one.
 * Inert to pointers; put it in a `position: relative` host beside the scroller.
 */
export function ScrollEdgeFade({
  edge,
  webRtl,
  testID,
}: {
  edge: 'start' | 'end';
  webRtl: boolean;
  testID?: string;
}) {
  const fill = useSurfaceFill();
  const id = `${useSvgIdPrefix('bloom-scroll-edge-fade')}gradient`;
  const atLeft = (edge === 'start') !== webRtl;
  return (
    <View
      pointerEvents="none"
      testID={testID}
      style={{
        position: 'absolute',
        top: 0,
        bottom: 0,
        width: SCROLL_EDGE_FADE_WIDTH,
        ...(atLeft ? { left: 0 } : { right: 0 }),
      }}
    >
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={id} x1={atLeft ? '0' : '1'} y1="0" x2={atLeft ? '1' : '0'} y2="0">
            <Stop offset="0" stopColor={fill} stopOpacity={1} />
            <Stop offset="1" stopColor={fill} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#${id})`} />
      </Svg>
    </View>
  );
}
