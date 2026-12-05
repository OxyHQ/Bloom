/**
 * Window-edge geometry and screen-scope coordination, shared by every floating
 * surface and every piece of scroll-linked chrome.
 *
 * `edge` answers "how far from the edge"; `bottom-edge` and `top-edge` answer
 * "what is already parked there"; `scroll-offset` answers "which scroller am I
 * following". A surface that floats at an edge needs the first two; chrome that
 * reacts to scrolling needs the third. `screen-scope` answers "am I my own
 * screen" — a modal or a sheet, whose chrome must claim and read its own edges
 * rather than the screen's underneath.
 */
export { EDGE_GAP, windowEdgeGap } from './edge';
export { BottomEdgeProvider, useBottomEdgeInset, useClaimBottomEdge } from './bottom-edge';
export { TopEdgeProvider, useClaimTopEdge, useTopEdgeInset } from './top-edge';
export { ScrollOffsetProvider, useScrollOffset } from './scroll-offset';
export { ScreenScope } from './screen-scope';

export { ToolbarDockProvider, useToolbarDockInset } from './toolbar-dock';
export { StickySection } from './StickySection';
export type { StickySectionProps } from './StickySection';

export { ScrollMetricsProvider } from './scroll-metrics';
export { useScrollMetricsBinding } from './use-scroll-metrics-binding';
export type { ScrollMetricsBindingOptions } from './use-scroll-metrics-binding';
export { ScrollArea } from './ScrollArea';
export { ScrollBar } from './ScrollBar';
export type {
  ScrollAreaProps,
  ScrollAreaScrollbar,
  ScrollAreaScrollbarSide,
  ScrollBarProps,
} from './types';
export { useAnimatedScrollMetricsBinding } from './use-animated-scroll-metrics-binding';
export type { AnimatedScrollMetricsBindingOptions } from './use-animated-scroll-metrics-binding';

export { ResizeHandle } from './ResizeHandle';
export type { ResizeHandleProps, ResizeHandleVariant } from './types';
export { ScrollSurface } from './ScrollSurface';
export type { ScrollSurfaceProps } from './types';

export { Toolbar } from './Toolbar';
export type { ToolbarProps } from './types';

export {
  AutoHideBar,
  AutoHideBarBand,
  AutoHideBarBody,
  AutoHideBarRegion,
  useAutoHideBar,
} from './AutoHideBar';
export type {
  AutoHideBarController,
  AutoHideBarMotion,
  AutoHideBarOptions,
  AutoHideBarProps,
} from './types';

export { useContentSafeAreaInsets } from './safe-area-ownership';

export { ScrollEdgeMask } from './ScrollEdgeMask';
export type { ScrollEdgeMaskProps } from './scroll-edge-mask-shared';
