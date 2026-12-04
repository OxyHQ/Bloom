import type { BloomSize } from '../appearance';
import type { ScrollHandlerProcessed } from 'react-native-reanimated';
import type { ComponentRef, ReactNode, Ref, RefObject } from 'react';
import type { MotionSpec } from '../motion/spec';
import type { ScrollView, ScrollViewProps, StyleProp, View, ViewStyle } from 'react-native';

/**
 * When the scrollbar is drawn:
 * - `scroll` (web default): while the content is scrolling and a moment after, and while the pointer
 *   is on the bar;
 * - `hover`: while the pointer is anywhere over the area;
 * - `always`: whenever there is something to scroll;
 * - `never`: not at all — the area still scrolls.
 */
export type ScrollAreaScrollbar = 'scroll' | 'hover' | 'always' | 'never';

/**
 * Which inline edge a vertical scrollbar sits on: `end` (default) is the right edge in LTR and
 * the left in RTL; `start` is the opposite one. Logical, so it follows the writing direction.
 */
export type ScrollAreaScrollbarSide = 'start' | 'end';

export interface ScrollAreaProps extends ScrollViewProps {
  /** Viewport decoration above content and below scroll indicators. It must not handle input. */
  viewportOverlay?: ReactNode;
  /** Reanimated scroll handler, composed on the UI thread with Bloom metrics. onScroll remains a plain JS observer. */
  animatedHandler?: ScrollHandlerProcessed<Record<string, unknown>>;
  /**
   * The scrolling viewport itself. On the web `style` sizes the outer area and
   * this the scroller inside it; on native they are one node.
   */
  viewportStyle?: StyleProp<ViewStyle>;
  /** When the scrollbar shows. Web defaults to `'scroll'`; native scrolls without an indicator by default. */
  scrollbar?: ScrollAreaScrollbar;
  /** The bar's thickness: `sm` 4px (default) or `md` 6px, each growing 2px under the pointer. */
  size?: 'sm' | 'md';
  /**
   * The inline edge a vertical bar sits on. Default `'end'`. Web only: a native scroller's
   * indicator is the system's and stays where the platform draws it. Ignored when `horizontal`.
   */
  scrollbarSide?: ScrollAreaScrollbarSide;
  /** The underlying `ScrollView`: `scrollTo`, `scrollToEnd` and the rest work on it. */
  ref?: Ref<ComponentRef<typeof ScrollView>>;
}

export interface ScrollBarProps {
  /** Existing scroll owner: DOM element, ScrollView or virtualized list ref. No extra viewport is created. */
  target: RefObject<unknown> | 'document';
  /** Cross-axis clearance for persistent viewport chrome (document bars). */
  offset?: number;
  /** When the bar shows. Default `'scroll'`; `'never'` hides both indicators on web. */
  scrollbar?: ScrollAreaScrollbar;
  /** The bar's thickness: `sm` 4px (default) or `md` 6px. */
  size?: 'sm' | 'md';
  /** Which inline edge a vertical bar sits on. Default `'end'`. Ignored when `horizontal`. */
  side?: ScrollAreaScrollbarSide;
  /** The bar lies along the bottom edge instead of the inline end. */
  horizontal?: boolean;
  /** Room kept free at the track's ends, for chrome that floats over the scroller. */
  insets?: { start?: number; end?: number };
}

/**
 * How a resize handle draws:
 * - `grip` (default): a 15×25 grip with three lines that follows the pointer
 *   along the edge, on a 20px strip straddling it — a panel's edge.
 * - `pill`: a 4×36 bar, radius 2, centred on the separator in the foreground
 *   colour, at 32% under the pointer or keyboard focus and 55% while dragging,
 *   and nothing at rest — the divider between a split's panes.
 */
export type ResizeHandleVariant = 'grip' | 'pill';

export interface ResizeHandleProps {
  /** Separator orientation; horizontal separators resize panel heights. */
  orientation?: 'vertical' | 'horizontal';
  /** How the handle draws. Default `grip`. */
  variant?: ResizeHandleVariant;
  /**
   * Depth of the hit strip across the separator, centred on it, px. Default 20
   * for `grip` and 11 for `pill` (a 7px gap and 2px of each pane).
   */
  thickness?: number;
  /** Pointer went down on the grip. */
  onResizeStart?: () => void;
  /** Distance along the resize axis from the drag start, px. */
  onResize: (dx: number) => void;
  onResizeEnd?: () => void;
  /** Names the separator. `'Resize panels'` in English. */
  label?: string;
  /** Keyboard nudge (web: ←/→ move by 16). */
  onNudge?: (dx: number) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** A self-contained scroll viewport with shared scroll-edge effects. */
export interface ScrollSurfaceProps extends ScrollAreaProps {
  /** Normal-flow chrome retained at the top while it fits alongside the footer. */
  stickyHeader?: ReactNode;
  /** Keep the scrollbar's track clear of the header while the header is sticky. */
  insetScrollbarForStickyHeader?: boolean;
  /** Normal-flow chrome retained at the bottom; oversized chrome scrolls normally. */
  stickyFooter?: ReactNode;
  /** Layout of the outer host. `style` continues to size its inner ScrollArea. */
  hostStyle?: StyleProp<ViewStyle>;
  /** Actual backing fill when the semantic surface is composited by a parent. */
  fadeColor?: string;
  /** Opt into the nearest actual material paint. An explicit fadeColor is otherwise preserved. */
  matchSurfacePaint?: boolean;
  /** Depth of each scroll-edge fade, in pixels. Defaults to 24. */
  fadeHeight?: number;
  surface?: 'primary' | 'secondary' | 'full';
  scrollRef?: Ref<ComponentRef<typeof ScrollView>>;
  label?: string;
  fadeBottom?: boolean;
}

/** A responsive command row: tools scroll while primary actions stay reachable. */
export interface ToolbarProps {
  /** App-scale spacing; omitted size inherits BloomScope. */
  size?: BloomSize;
  children?: React.ReactNode;
  actions?: React.ReactNode;
  /** A summary or secondary row below the tools. */
  accessory?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface AutoHideBarMotion {
  /** Collapsing. Default ease-out-quad over 150ms. */
  hide?: MotionSpec;
  /** Coming back, revealed or peeked. Default ease-out-cubic over 200ms. */
  show?: MotionSpec;
}

/** What `useAutoHideBar` needs: an `AutoHideBar` without its bar, summary and body. */
export type AutoHideBarOptions = Omit<
  AutoHideBarProps,
  'bar' | 'summary' | 'children' | 'style' | 'testID'
>;

/**
 * One auto-hiding region's state and motion, from `useAutoHideBar`: hand it to
 * `AutoHideBarBody` around the content it slides and to `AutoHideBarRegion`
 * (or `AutoHideBarBand`) wherever the bar is drawn, including a bar shared by
 * several bodies that follows the current one.
 */
export interface AutoHideBarController {
  /** `shown`, `collapsed` to its strip, or `peek` (back over the body while hovered). */
  mode: 'shown' | 'collapsed' | 'peek';
  height: number;
  strip: number;
  hiddenBar: boolean;
  label: string;
  fill: string;
  controls: {
    stripHoverIn: () => void;
    stripHoverOut: () => void;
    barHoverIn: () => void;
    barHoverOut: () => void;
    reveal: () => void;
  };
  bodyRef: Ref<ComponentRef<typeof View>>;
  /** The controls' and summary's presence (web fades them piece by piece). */
  presence: Record<'controls' | 'summary', { presence: number; duration: number; easing: string }>;
  styles: { body: unknown; band: unknown; controls: unknown; summary: unknown };
}

export interface AutoHideBarProps {
  /** The full bar (a `Toolbar`, a browser's address row). Drawn at `height`. */
  bar: ReactNode;
  /** What the collapsed strip shows: a page's host, a document's name. Strings are drawn muted. */
  summary?: ReactNode;
  /**
   * The owner's decision that the bar should step aside (a page scrolled down,
   * a reader mode). Hovering only peeks it; pressing the strip calls
   * `onReveal`, and the owner clears this to bring it back.
   */
  collapsed: boolean;
  /** The bar's height. Default 41. */
  height?: number;
  /** The strip left while collapsed. Default 20. */
  collapsedHeight?: number;
  /** The collapsed strip was pressed. */
  onReveal?: () => void;
  /** Hovering the strip shows the whole bar over the body for a while. Default true. */
  peek?: boolean;
  /** How long the pointer rests on the strip before the bar peeks, ms. Default 150. */
  peekDelay?: number;
  /** How long after the pointer leaves a peeked bar it collapses again, ms. Default 250. */
  unpeekDelay?: number;
  motion?: AutoHideBarMotion;
  /** The band behind the bar. Default: the fill of the surface it sits on. */
  background?: string;
  /** Names the strip's button. `"Show toolbar"` in English. */
  revealLabel?: string;
  /** The body under the bar: laid out once per change, never per frame. */
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}
