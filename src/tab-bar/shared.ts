/**
 * Ported from expo-glass-tabs v0.1.1 — src/glass-tab-bar.tsx
 * (MIT © 2026 David Mokos).
 *
 * Geometry, motion constants, theme resolution and the contracts for the two
 * injected platform components. Everything here is platform-neutral — no
 * expo-router or react-native-screens — because
 * this module is pulled into the native bundle, the web bundle and a consumer's
 * `tsc` alike.
 */
import { useMemo, type ComponentType } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import type { AnimatedStyle } from 'react-native-reanimated';

import type { ThemeColors } from '../theme/types';
import { useTheme } from '../theme/use-theme';
import type { TabBarItem, TabBarTheme } from './types';

// ---------------------------------------------------------------------------
//  Geometry
//
//  Every dimension the bar animates is a constant here rather than a measured
//  layout: the highlight's position, the item box height and the capsule radius
//  are all derived from these on the UI thread each frame. Measuring instead
//  would put a layout round-trip between the finger and the pixels.
// ---------------------------------------------------------------------------

/**
 * The bar's height: Apple's tab bar (iOS 26 and 27), measured at 62pt on an iPhone Air and an
 * iPhone 17 Pro, the same height as the search circle beside it. A FAB beside the bar takes it too.
 */
export const EXPANDED_HEIGHT = 62;
export const MINIMIZED_HEIGHT = 44;
/** Fraction of shared collapse progress that frees the editor's horizontal lane. */
export const DOCK_NAVIGATION_PHASE = 0.6;
/** Extra horizontal inset applied to the pill when minimized (per side). */
export const MINIMIZED_INSET = 34;
/** Outer margin between the pill and the screen edges (per side). */
export const BAR_MARGIN = 12;
/** Inner inset between the capsule wall and the tab items. */
export const ROW_PAD_H = 4;
/** Comfortable ceiling for one expanded tab; the bar grows with its item count. */
export const MAX_EXPANDED_ITEM_WIDTH = 88;
/** An icon-only rail keeps the larger hit lane separate from the moving capsule. */
export const BARE_TAB = {
  cellWidth: 108,
  railHeight: 50,
  highlightWidth: 70,
  highlightHeight: 46,
  bottomGap: 6,
} as const;
export const LABEL_HEIGHT = 13;
export const ICON_SIZE = 21;
/**
 * Space between icon and label — folded into the label's animated height so it
 * fully disappears when minimized (keeps the icon perfectly centered).
 */
export const ITEM_GAP = 2;
export const LABEL_BLOCK = LABEL_HEIGHT + ITEM_GAP;
/** The icon's room above and below it in the minimized bar. */
export const ITEM_PAD_V = 7;
/**
 * The selection pill's inset from the bar's wall, on every side: Apple's selected tab sits on a pill that nearly
 * fills the bar, 4pt in from its top, bottom and end (measured on iOS 26 and 27). The row's own inset
 * (`ROW_PAD_H`) is the same 4.
 */
export const HIGHLIGHT_INSET = 4;
/** Highlight content heights — radius must track h/2 for a true capsule. */
export const HIGHLIGHT_EXPANDED = EXPANDED_HEIGHT - HIGHLIGHT_INSET * 2;
export const HIGHLIGHT_MINIMIZED = ICON_SIZE + ITEM_PAD_V * 2;
/** The icon's room above it in the expanded bar: icon and label centred in the pill. */
export const ITEM_PAD_V_EXPANDED = (HIGHLIGHT_EXPANDED - ICON_SIZE - LABEL_BLOCK) / 2;
/** How far the bottom progressive blur bleeds above the pill. */
export const BLUR_BLEED = 44;
/** Label type size. Small by design — the icon carries the meaning. */
export const LABEL_FONT_SIZE = 9.5;

/**
 * How long a press must be held before `onIndexLongPress` fires.
 *
 * Comfortably above the tap gesture's own 400ms ceiling: the two can never both
 * be candidates at the same instant, so arming the long press cannot cost the
 * bar a tap. Matches the platform long-press feel (iOS ~0.5s).
 */
export const LONG_PRESS_MIN_DURATION = 500;

// ---------------------------------------------------------------------------
//  Theme
// ---------------------------------------------------------------------------

/**
 * Resolve the bar's five colors from Bloom's theme tokens, with an optional
 * partial override on top.
 *
 * Upstream hardcoded a dark palette (`#FFFFFF` / `rgba(10,10,12,0.55)` / …),
 * which would ignore the active preset and read as a black bar in a light
 * theme. Each role maps onto the token that already carries that meaning, so
 * the bar follows `BloomThemeProvider` for free:
 *
 *   - the selected tab's icon and label take the accent (`primary`), the others
 *     the foreground that reads on the material (`text`), as Apple's tab bar does;
 *   - the highlight is a neutral darkening of the material, never a colour: the
 *     `shadow` token (black at 10% light / 30% dark), translucent, so the
 *     material shows through it (the selected tab of Apple's tab bar);
 *   - the card token is painted at 72% on the web (opaque on native); explicit tint alpha is preserved;
 *
 * Overrides are coalesced key by key (not spread) so an explicit `undefined` in
 * a partial can never punch a hole in the resolved theme.
 */
export function resolveTabBarTheme(
  colors: ThemeColors,
  overrides?: Partial<TabBarTheme>,
  bareScheme?: 'light' | 'dark',
): TabBarTheme {
  const selectedInk = bareScheme
    ? bareScheme === 'dark'
      ? colors.white
      : colors.black
    : colors.primary;
  return {
    activeTint: overrides?.activeTint ?? selectedInk,
    inactiveTint: overrides?.inactiveTint ?? colors.text,
    highlight: overrides?.highlight ?? colors.shadow,
    blurTint: overrides?.blurTint ?? colors.card,
  };
}

/**
 * Hook form of {@link resolveTabBarTheme}.
 *
 * Memoized on the individual override VALUES rather than on the `overrides`
 * object: callers pass an inline literal (`theme={{ highlight: '#…' }}`), whose
 * identity changes every render. The resolved theme feeds a React context and a
 * reanimated dependency array, so a fresh identity per render would re-render
 * every button and rebuild the label mapper for nothing.
 */
export function useTabBarTheme(overrides?: Partial<TabBarTheme>, bare = false): TabBarTheme {
  const { colors, isDark } = useTheme();
  const { activeTint, inactiveTint, highlight, blurTint } = overrides ?? {};

  return useMemo(
    () =>
      resolveTabBarTheme(
        colors,
        {
          activeTint,
          inactiveTint,
          highlight,
          blurTint,
        },
        bare ? (isDark ? 'dark' : 'light') : undefined,
      ),
    [colors, isDark, bare, activeTint, inactiveTint, highlight, blurTint],
  );
}

// ---------------------------------------------------------------------------
//  Injected platform components
//
//  `TabBarBase` is platform-agnostic and receives its two platform-specific
//  pieces as component props (the same shape as `BottomSheetBase`'s `Shell`).
//  The three surface variants and the two glyph variants implement these exact
//  signatures, which is what makes the resolution paths interchangeable:
//  Metro picks `*.native.tsx`, the `browser` export condition picks the entry
//  that imports `*.web.tsx`, everything else gets the neutral file.
// ---------------------------------------------------------------------------

export type TabBarSurfaceComponent = ComponentType<TabBarSurfaceProps>;

export interface TabBarSurfaceProps {
  /** Final CSS tint; the raw theme remains available to native colour math. */
  paintFill?: string;
  /** Resolved theme — the surface paints `blurTint`. */
  theme: TabBarTheme;
  /**
   * Animated capsule shape (a `borderRadius` tracking the animated height).
   * It rides on the surface itself rather than on a clipping parent, so the
   * material's shadow and rim are not masked.
   *
   * Typed through `AnimatedStyle` because this always receives a
   * `useAnimatedStyle` result, which reanimated 4.5 returns as an opaque
   * `AnimatedStyleHandle` rather than the plain style object 4.2 handed back.
   * Same reason `BottomSheetProps.style` is typed this way. Every variant
   * forwards it into an `Animated.View`, so the
   * wider type is what they genuinely accept.
   */
  style: StyleProp<AnimatedStyle<ViewStyle>>;
}

export interface TabBarGlyphProps {
  item: TabBarItem;
  /** Color for THIS layer — the bar renders one glyph per crossfade layer. */
  tint: string;
  /** Rendered icon size in px ({@link ICON_SIZE}). */
  size: number;
  /**
   * Which crossfade layer this is: `false` for the inactive one underneath,
   * `true` for the one fading in on top. The active layer renders
   * `item.activeIcon` when the item has one, so a set that expresses selection
   * by shape (outline → filled) crossfades between two different nodes rather
   * than between two tints of the same node.
   */
  active: boolean;
}
