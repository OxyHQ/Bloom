import { createContext, useContext, type RefObject, type ReactNode } from 'react';
import type { ScrollOffsetStore } from '../scroll/store';
import type { ProfileColor } from '../theme/color-presets';
import type { ScrollMetrics } from '../layout/scroll-metrics';
import type { SharedValue } from 'react-native-reanimated';

export interface ScreenContextValue {
  active: boolean;
  /** A content-sized overlay keeps intrinsic block size until its host ceiling. */
  contentSized?: boolean;
  scrollY: SharedValue<number>;
  collapseProgress: SharedValue<number>;
  collapseTarget: SharedValue<number>;
  activeScrollerId: SharedValue<string | null>;
  /** Document-flow Screen has already reserved its content clearance. */
  contentInsetsHandled?: boolean;
  /** A keyboard-following footer reserves native scroll content rather than shrinking its viewport. */
  bottomInsetHandled?: boolean;
  /**
   * Set (false) once a native `scroll="auto"` Screen's scroller has claimed the top inset: the
   * scroller pads its content clear of the header, so the content runs under it.
   */
  topInsetHandled?: boolean;
  /** A native auto Screen's scroller claims the header's height as its own top inset; returns the release. */
  claimTopInset?: () => () => void;
  /** Native focused-input scrolling follows the Screen's measured keyboard footer. */
  keyboardFollow?: boolean;
  keyboardFooterHeight?: number;
  /** Web `documentScroll`: the window is this screen's scroller, so content stays in document flow. */
  documentScroll?: boolean;
  /** `headerPlacement="overlay"`: the header floats over the content, which runs under it. */
  headerOverlays?: boolean;
  /** Measured footprint an overlay leaves for content that should start below its controls. */
  overlayHeaderHeight?: number;
  topInset: number;
  bottomInset: number;
}

export type ScreenNavigationState = Pick<
  ScreenContextValue,
  'collapseProgress' | 'collapseTarget' | 'activeScrollerId'
> & { bottomInset?: number };
export const ScreenNavigationContext = createContext<ScreenNavigationState | null>(null);

/** Only the Screen header slot owns chrome positioning; content headers remain independent. */
export const ScreenFooterContext = createContext<ScreenContextValue | null>(null);

export const ScreenHeaderContext = createContext<ScreenContextValue | null>(null);

export const ScreenContext = createContext<ScreenContextValue | null>(null);
export function useScreenContext() {
  return useContext(ScreenContext);
}
/**
 * The room the screen's chrome takes over its content (its header above, the bottom bar below,
 * each with the safe area under it), in points; `null` outside a `Screen`. What the language's
 * `@Environment(\.contentInsets)` reads.
 */
export function useScreenInsets(): { readonly top: number; readonly bottom: number } | null {
  const screen = useScreenContext();
  return screen ? { top: screen.topInset, bottom: screen.bottomInset } : null;
}
export function useScreen(): ScreenContextValue {
  const screen = useScreenContext();
  if (!screen) throw new Error('Screen content must be rendered inside <Screen>.');
  return screen;
}

export interface ScreenViewportValue {
  kind: 'document' | 'element' | 'native';
  scrollRef: RefObject<unknown> | null;
  metrics: ScrollMetrics;
  active: boolean;
  scrollTo(options: { x?: number; y?: number; animated?: boolean }): void;
  listRestoration?: { store: ScrollOffsetStore; id: string };
  /** Internal natural-content measurement, independent of the viewport's flex fill. */
  contentRef?: RefObject<unknown>;
  setIntrinsicContentHeight?: (source: object, height: number | null) => void;
}
export const ScreenViewportContext = createContext<ScreenViewportValue | null>(null);
/** The screen's existing scroll owner; never creates another scroll container. */
export function useScreenViewport(): ScreenViewportValue | null {
  return useContext(ScreenViewportContext);
}
/** Host metadata, independent of the screen's declarative chrome. */
export interface ScreenHostValue {
  /** The first Screen contributes intrinsic height to a content-sized surface. */
  sizing?: 'content' | 'fill';
  /** Overlays own independent screen state and must not restore the underlying route. */
  restoreScroll?: boolean;
  active: boolean;
  restoresDocument?: boolean;
  headerActions?: ReactNode;
  /** A native overlay is measured once by the panel, outside its navigator. */
  panelFooterHeight?: number;
  /** Native panel overlays use the focused page's actual backing for their fade. */
  claimPanelFill?: (fill: string) => () => void;
  /** Inset and web panel chrome is measured with the route Screen footer. */
  bottomBar?: ReactNode;
  bottomBarPlacement?: 'inset' | 'overlay';
  /** The active screen's colour (a preset or an exact seed), for the panel or shell hosting it. */
  claimColor?: (color: ProfileColor) => () => void;
  navigation?: { canGoBack: boolean; canGoForward: boolean; back(): void; forward(): void };
  /**
   * The app's route Back (`BloomProvider back`) for a host without a history of
   * its own. Overlays, nested screens and root pages do not carry it.
   */
  back?: () => void;
  kind?: ScreenViewportValue['kind'];
  scrollRef?: RefObject<unknown>;
  metrics?: ScrollMetrics;
}
export const ScreenHostContext = createContext<ScreenHostValue>({ active: true });
