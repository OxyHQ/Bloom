import type { ScreenKind } from './content';
import type { AppColorName } from '../theme/color-presets';
import type { ReactNode, Ref } from 'react';
import type { ScrollViewProps, ViewProps, StyleProp, ViewStyle } from 'react-native';
import type { ScrollRestorationBinding } from '../scroll/types';
import type { ScrollHandlerProcessed } from 'react-native-reanimated';

export interface ScreenProps extends ViewProps {
  /** Body semantics shared with ScreenContent; canvas owns its own viewport. */
  kind?: ScreenKind;
  /** Local screen recipe, including its enclosing panel surface. Restored on departure. */
  colorPreset?: AppColorName;
  /**
   * Exact RGB seed (`#rrggbb`). Takes precedence over `colorPreset`; roles use Bloom's colour
   * engine. Claimed like a preset: it themes the same content, panel and shell.
   */
  seed?: string;
  topToolbar?: ReactNode;
  /**
   * auto (the default) uses the host's document/column viewport. content lets an explicit list
   * bind the scroll/inset contract. none reserves chrome around a bounded canvas
   * (board, map or editor) without adding a scrolling viewport.
   */
  scroll?: 'auto' | 'content' | 'none';
  /** Overlay chrome paints above content without reserving its height. */
  topToolbarPlacement?: 'inset' | 'overlay';
  /**
   * `overlay` floats `bottomBar` over the content, whose scroller pads its end
   * clear of it (a reply prompt under a thread). `inset` (default) keeps the
   * content above it (a chat composer the thread is anchored to).
   */
  bottomBarPlacement?: 'inset' | 'overlay';
  /** Per-screen bottom toolbar paint. The root's transparent policy also covers this slot. */
  bottomBarScrollEdge?: 'auto' | 'none';
  /** Disable all descendant scroll writers when a navigator retains this screen. */
  active?: boolean;
  /** inherit shell navigation motion; shared establishes a shell; isolated resets it for a modal. */
  navigationScope?: 'inherit' | 'shared' | 'isolated';
  /** Web document flow: bind window scrolling automatically, reserve chrome clearance, and keep chrome sticky within this column. Explicit list bindings take priority. */
  documentScroll?: boolean;
  bottomBar?: ReactNode;
  /**
   * A layer behind everything the screen draws — top toolbar, content and bottom bar — filling the whole
   * screen box and never interactive: a wallpaper, a gradient, an animated field. A child laid out
   * `position: absolute; inset: 0` fills only the content area, which stops where an inset bottom
   * bar begins; this one reaches under the bar (and under an overlay top toolbar). It is clipped to the
   * screen's box.
   */
  underlay?: ReactNode;
  /**
   * Navigation hides by default; `visible` keeps its position while typing.
   * Native `follow` moves bottom chrome with the keyboard and makes ScreenScrollView
   * keep the focused input above it. Requires react-native-keyboard-controller and
   * its root KeyboardProvider. Web retains the ordinary Screen viewport.
   */
  bottomBarKeyboardBehavior?: 'hide' | 'visible' | 'follow' | 'chat';
  /** Resting inset for a chat bottom toolbar. Defaults to the safe area the host has not consumed. */
  keyboardBottomInset?: number;
  /**
   * This screen's own bar takes the place of the app's bottom navigation (an
   * `AppShell` bottom bar): a post's reply prompt with the tabs docked beside it.
   * While the screen is in front the app's bar steps aside in one cut, on the UI
   * thread — it stays mounted, nothing re-renders and the screens under it keep
   * their geometry — and this screen's bar and content sit on the window's edge,
   * not on the app's bar. It holds from the screen's first frame, before a
   * `bottomBar` that waits for `useScreenEntered` mounts. Where the app's bar
   * reserves its space in a web document, the shell still has to drop the bar.
   */
  replacesBottomBar?: boolean;
  /**
   * The page's own floating action (a "new folder"). It floats over the
   * content, which scrolls under it and pads its end clear of it, and the
   * shell's floating action steps aside while this screen is in front.
   */
  primaryAction?: ReactNode;
  /** Logical alignment of the screen-owned floating action. */
  primaryActionPlacement?: 'start' | 'center' | 'end';
  /** Show a panel-switch action only while this region is shown alone. */
  primaryActionVisibility?: 'always' | 'alone';
  /**
   * What reselecting this screen means — pressing the place the reader is
   * already on: usually `{ refresh }`. Answered only while the screen is active.
   * Content inside the screen can declare it with `useScreenReselectHandler`.
   */
  reselect?: import('./reselect').ScreenReselectHandler;
  /** Initial footprint before layout; include any safe area in custom values. */
  topToolbarHeight?: number;
  bottomBarHeight?: number;
  /** Extra visual clearance beyond the measured bottom chrome. */
  contentClearance?: number;
}

export interface ScreenScrollOptions {
  /** Only the focused screen/list may drive chrome. */
  active?: boolean;
  /** Existing restoration binding for this same scroll ref. */
  restoration?: ScrollRestorationBinding;
  handler?: ScrollHandlerProcessed | null;
  /**
   * How to move this scroller. With it, the scroller answers its screen's
   * reselect (back to the top) and `useFrontScroller()` while it is active.
   * Bloom's own scrollers pass it; a list bound by hand should too.
   */
  scrollToOffset?: (offset: number) => void;
}

export interface ScreenScrollViewProps
  extends Omit<ScrollViewProps, 'onScroll'>,
    Omit<ScreenScrollOptions, 'scrollToOffset'> {
  /** Observes the existing screen viewport on both platforms; creates no scroll owner. */
  onScroll?: ScrollViewProps['onScroll'];
  /**
   * Lays the content out in a view of its own inside the scroll's content
   * container: `contentContainerStyle` styles that view, and the chrome
   * footprint pads the container around it (which grows to the viewport), so
   * the content's own padding, gap and alignment are the view's alone. A
   * document scroll's content is one view already, styled the same way.
   */
  contentView?: boolean;
  /**
   * Called once each time the end of the content comes within
   * `onEndReachedThreshold` viewports — on native from the scroll view, in a web
   * `Screen documentScroll` from the window. Re-arms when the user scrolls back
   * out of range or the content changes length, so a page that arrives still
   * short of the viewport asks for the next one. Guard on your own in-flight flag.
   */
  onEndReached?: () => void;
  /** Viewport-relative distance from the end that fires `onEndReached`. Default 2, as `FlatList`. */
  onEndReachedThreshold?: number;
}

export interface ScreenPagerHandle {
  scrollToIndex(index: number, options?: { animated?: boolean }): void;
}
export interface ScreenPagerProps<Item> {
  data: readonly Item[];
  keyExtractor(item: Item, index: number): string;
  renderItem(info: { item: Item; index: number; viewportHeight: number }): ReactNode;
  onIndexChange?(index: number): void;
  onEndReached?(): void;
  /** Number of useful viewports before the end. */
  onEndReachedThreshold?: number;
  /** Keep distant items as correctly sized placeholders on web. */
  renderRadius?: number;
  ref?: Ref<ScreenPagerHandle>;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/** Platform bindings used by shared implementations that render screen chrome. */
export interface ScreenComponents {
  Screen: typeof import('./Screen').Screen;
  ScreenScrollView: typeof import('./ScreenScrollView').ScreenScrollView;
}
