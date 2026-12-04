import { useScrollEdge } from '../screen/scroll-edge';
import { resolvePaintMode } from '../theme/paint';
import { useThemeRecipe, useThemePaint } from '../theme/use-theme-paint';
import { useSurfaceFillRecipe } from '../styles/surface-levels';
import { resolveTabBarTheme } from './shared';
import { pointerEventsStyle } from '../styles/pointer-events';
import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import { TabBarSurface } from './surface';
import { useLensFrame, withLens } from '../floating/lens/lens-frame';
import { SurfacePaint } from '../surface/SurfacePaint';
import { IS_WEB } from '../styles/platform';
import { borderRadius } from '../styles/tokens';
import { surfaceStyle } from '../shapes/surface-style';
import { SURFACE_SHAPES } from '../design-tokens/shapes';
/**
 * Ported from expo-glass-tabs v0.1.1 — src/glass-tab-bar.tsx
 * (MIT © 2026 David Mokos).
 *
 * The platform-agnostic body of the floating tab bar: gestures, springs, every
 * animated style, the highlight geometry and the button. The only pieces that
 * differ per platform are injected as component props — the `Blur` behind
 * the bar, and the `Glyph` (the item's own Bloom icon node). Same shape as
 * `BottomSheetBase`'s `Shell`.
 *
 * Nothing here imports expo-router or react-native-screens, so this file is
 * safe in a web bundle and in a consumer's type-check.
 */
import {
  Children,
  Fragment,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ComponentType,
} from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type PressableStateCallbackType,
  type ViewStyle,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  interpolateColor,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  useDerivedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { moveSelection, SELECTION_FADE } from '../motion/selection-motion';
import { useHaptics } from '../hooks/use-haptics';
import { useDirectionProps, useIsRtl } from '../hooks/use-is-rtl';
import { useClaimBottomEdge } from '../layout/bottom-edge';
import { windowEdgeGap } from '../layout/edge';
import type { ProgressiveBlurProps } from '../progressive-blur/types';
import { useSurfaceLayer } from '../surface/use-surface-layer';
import { SurfaceLevelProvider, surfaceFillVars } from '../styles/surface-levels';
import { setMinimized, useMinimizeState } from './context';
import {
  BAR_MARGIN,
  BARE_TAB,
  BLUR_BLEED,
  EXPANDED_HEIGHT,
  HIGHLIGHT_EXPANDED,
  HIGHLIGHT_MINIMIZED,
  MAX_EXPANDED_ITEM_WIDTH,
  ICON_SIZE,
  ITEM_GAP,
  ITEM_PAD_V,
  ITEM_PAD_V_EXPANDED,
  LABEL_FONT_SIZE,
  LONG_PRESS_MIN_DURATION,
  MINIMIZED_HEIGHT,
  DOCK_NAVIGATION_PHASE,
  MINIMIZED_INSET,
  ROW_PAD_H,
  useTabBarTheme,
  type TabBarGlyphProps,
} from './shared';
import type { TabBarButtonProps, TabBarProps, TabBarTheme } from './types';
import { useScreenContext } from '../screen/context';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
import { MINIMIZE_SPRING } from './context';
import { useCssSafeAreaInsets } from '../hooks/use-css-safe-area-insets';

/**
 * What a `TabBarButton` needs from the bar it sits in. `null` when a button is
 * rendered standalone, which keeps a lone button usable (it just falls back to
 * its own `isFocused` for tinting and has no highlight to drive).
 */
type BarContextValue = {
  bare: boolean;
  scrollable: boolean;
  collapseActive: boolean;
  expand: () => void;
  /** Live highlight position, in tab units. Fractional while scrubbing. */
  progress: SharedValue<number>;
  slideIndex: SharedValue<number>;
  /**
   * Highlight visibility, 0–1. Below 1 only when the bar has NO selection (an
   * `activeIndex` that names no tab). Buttons fold it into their own active
   * tint so a faded-out capsule leaves no glyph and no label lit.
   */
  highlightOpacity: SharedValue<number>;
  /** True while a scrub is in progress — the finger owns the highlight. */
  isDragging: SharedValue<boolean>;
  theme: TabBarTheme;
  paintTheme: TabBarTheme;
  /** Set only on the CONTROLLED path (see `TabBarProps.activeIndex`). */
  activeIndex: number | undefined;
  /**
   * True while a driver owns the highlight's POSITION (see
   * `TabBarProps.activeProgress`). Buttons read it to stand down: their focus
   * effect and their press must not spring `slideIndex` out from under a pager
   * mid-gesture. It says nothing about visibility, which stays where it was.
   */
  driven: boolean;
  /** Report a selection made by a button press. */
  selectIndex: (index: number) => void;
  longPressIndex: ((index: number) => void) | undefined;
  /** Set only when the bar was given `onIndexPressIn`. */
  pressInIndex: ((index: number) => void) | undefined;
};

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
/**
 * The bar's lens jelly, a fraction of the engine's: the engine swells a control by a lift of its
 * height, so a ~310 dp bar grows ~11 dp at each end under a press and leans up to ~15 dp more under
 * a drag across its tabs, past the 10 dp gap to the action beside it (seen on a Pixel 8a: the
 * stretched bar covered the FAB). At 0.35 both stay inside the gap.
 */
const BAR_JELLY = 0.35;

/** Where the bar's lens host sits: across the bar. */
const BAR_LENS_HOST = { alignSelf: 'stretch', flex: 1 } as const;

const BarContext = createContext<BarContextValue | null>(null);
const subscribeHydration = () => () => {};
const hydratedSnapshot = () => true;
const serverHydrationSnapshot = () => false;

/**
 * Whether the bar's `Tap` gesture has already reported the touch a button's
 * press came from. The gesture activates on RELEASE, after the `Pressable` has
 * fired, and it cancels that press on iOS alone:
 *
 * - iOS: RNGH sets `cancelsTouchesInView`, so a press that still arrives came
 *   from something the gesture never saw (VoiceOver, a hardware keyboard).
 * - Android: nothing is cancelled. Measured on a Pixel 10 Pro, one tap produced
 *   `PRESSABLE selectIndex(1)` AND `GESTURE tap selectIndex(1)` ~600ms apart.
 *   A press there cannot say whether it was a touch, so every press is taken
 *   for one.
 * - Web: nothing is cancelled either. Measured in Mention's web build, one
 *   mouse click reached `onIndexChange` twice. react-native-web says which
 *   input it was: a pointer press arrives as the DOM `click`, and a keyboard
 *   Enter or Space as `keyup`, which the gesture never sees.
 */
function gestureReportedPress(event: GestureResponderEvent): boolean {
  if (Platform.OS === 'android') return true;
  if (Platform.OS === 'web') return (event.nativeEvent as { type?: string }).type === 'click';
  return false;
}

function OptionalGesture({
  enabled,
  children,
  gesture,
}: {
  enabled: boolean;
  children: React.ReactNode;
  gesture: ReturnType<typeof Gesture.Race> | undefined;
}) {
  return enabled && gesture ? (
    <GestureDetector gesture={gesture} touchAction="none">
      {children}
    </GestureDetector>
  ) : (
    <Fragment>{children}</Fragment>
  );
}

interface TabBarBodyProps extends TabBarProps {
  Blur: ComponentType<ProgressiveBlurProps>;
}

/**
 * Floating tab bar with Revolut-style minimize-on-scroll, a sliding highlight
 * and finger scrubbing.
 */
function TabBarBody({
  Blur,
  children,
  activeIndex,
  activeProgress,
  onIndexChange,
  onIndexLongPress,
  onIndexPressIn,
  theme: themeOverrides,
  appearance = 'glass',
  haptics = true,
  blur = true,
  maxWidth,
  embedded = false,
  scrollable = false,
  minimizeProgress,
  minimizeBehavior = 'compact',
  onLayout,
  style,
  ...viewProps
}: TabBarBodyProps) {
  const insets = useCssSafeAreaInsets(useSafeAreaInsets());
  const bare = appearance === 'bare';
  const railHeight = bare ? BARE_TAB.railHeight : EXPANDED_HEIGHT;
  const highlightHeight = bare ? BARE_TAB.highlightHeight : HIGHLIGHT_EXPANDED;
  const [containerWidth, setContainerWidth] = useState(0);
  const minimized = useMinimizeState();
  const sourceProgress = minimizeProgress ?? minimized.progress;
  const screen = useScreenContext();
  const sourceTarget =
    screen?.collapseProgress === sourceProgress ? screen.collapseTarget : undefined;
  const tabCount = Math.max(Children.count(children), 1);
  const collapseActive =
    minimizeBehavior === 'active' &&
    activeIndex != null &&
    activeIndex >= 0 &&
    activeIndex < tabCount;
  const transparentEdge = useScrollEdge() === 'none';
  const reducedMotion = usePrefersReducedMotion();
  const foldedProgress = useDerivedValue(() => {
    const amount = reducedMotion ? Number(sourceProgress.value > 0.01) : sourceProgress.value;
    return Math.min(1, Math.max(0, amount / DOCK_NAVIGATION_PHASE));
  }, [reducedMotion, sourceProgress]);
  const progress = collapseActive ? foldedProgress : sourceProgress;
  const expand = useCallback(() => {
    setMinimized(minimized, 0);
    if (sourceTarget) sourceTarget.value = 0;
    if (sourceProgress !== minimized.progress)
      sourceProgress.value = reducedMotion ? 0 : withSpring(0, MINIMIZE_SPRING);
  }, [minimized, sourceProgress, sourceTarget, reducedMotion]);

  // Is a tab selected at all?
  //
  // The two states this distinguishes are NOT the same thing, and collapsing
  // them would silently kill the highlight for every router consumer:
  //
  //   - `activeIndex === undefined` is the FOCUS-DRIVEN path. The bar is not
  //     the writer at all — each `TabBarButton` supplies `isFocused` and drives
  //     the highlight itself (that is how the adapter keeps it correct through
  //     deep links and back gestures), so from the bar's side there is always a
  //     selection and the highlight is always visible.
  //   - NO SELECTION is `activeIndex` being a number that names no tab:
  //     negative, past the last tab, or fractional. Every consumer whose route
  //     set is larger than its tab set produces one — a `usePathname()`-derived
  //     index is -1 on every screen that is not a tab — and the highlight must
  //     then be gone rather than parked outside the pill.
  const hasSelection =
    activeIndex === undefined ||
    (Number.isInteger(activeIndex) && activeIndex >= 0 && activeIndex < tabCount);

  const slideIndex = useSharedValue(0);
  // Seeded from the CURRENT state, not from 0: a bar that mounts with a
  // selection must show its highlight on the first frame exactly as it always
  // has, and one that mounts without a selection must never flash it.
  const highlightOpacity = useSharedValue(hasSelection ? 1 : 0);
  // The web highlight is surface material, which fades its own layers: an
  // `opacity` on its host would make that host the backdrop root and the blur
  // would vanish for the whole fade. So the web follows the fade's DIRECTION
  // (every writer of `highlightOpacity` included: a scrub can show it too) and
  // hands it to the material as presence.
  const [highlightPresent, setHighlightPresent] = useState(hasSelection);
  useAnimatedReaction(
    () => highlightOpacity.value,
    (now, before) => {
      if (!IS_WEB || before === null || now === before) return;
      runOnJS(setHighlightPresent)(now > before);
    },
    [highlightOpacity, setHighlightPresent],
  );
  const isDragging = useSharedValue(false);
  const lastTicked = useSharedValue(-1);
  // The tabs are a flex row, so they mirror under RTL by themselves; the
  // highlight is a `translateX` from the start edge and the scrub reads a
  // PHYSICAL `event.x`, so both take the direction explicitly.
  const rtl = useIsRtl();
  const dir = rtl ? -1 : 1;
  // The capsule's `insetInlineStart` must resolve on the same side the row
  // mirrors to; react-native-web reads that from a `dir` prop, not `<html>`.
  const dirProps = useDirectionProps();
  const layer = useSurfaceLayer();
  const theme = useTabBarTheme(themeOverrides, bare);
  const parentRecipe = useSurfaceFillRecipe();
  const recipe = useThemeRecipe(
    (palette, documentMode, documentPreset) => {
      const modeTheme = resolveTabBarTheme(
        palette.colors,
        themeOverrides,
        bare ? (palette.isDark ? 'dark' : 'light') : undefined,
      );
      return {
        theme: modeTheme,
        material: resolveSurfaceMaterial({
          fill: modeTheme.blurTint,
          parentFill: resolvePaintMode(parentRecipe, documentMode, documentPreset),
        }),
      };
    },
    [themeOverrides, parentRecipe, bare],
  );
  const publishedFill = bare
    ? layer.parentFill
    : resolveSurfaceMaterial({
        fill: theme.blurTint,
        parentFill: layer.parentFill,
      }).publishedFill;
  const impact = useHaptics();

  // The pill's OUTER width (the box the animated minimize inset is applied
  // inside), and the single source of truth for it: the wrap's own layout, the
  // highlight geometry and the `indexAtX` scrub worklet all derive from this one
  // number. They have to, or a tap lands on a tab the highlight is not under —
  // the exact failure `maxWidth` exists to prevent, since narrowing the bar from
  // the outside with a `style` override moves only the pixels.
  //
  // The bar grows with its tab count instead of stretching a few actions across
  // the whole window. Each expanded slot gets at most a comfortable 88pt; more
  // tabs naturally grow the pill until it reaches the available width. An
  // explicit `maxWidth` remains an additional ceiling, never a width request.
  const availableWidth = Math.max(0, containerWidth - (embedded ? 0 : BAR_MARGIN * 2));
  const minimizeInset = embedded
    ? 0
    : Math.min(MINIMIZED_INSET, Math.max(0, (availableWidth - tabCount * 44 - ROW_PAD_H * 2) / 2));
  const contentWidth =
    tabCount * (bare ? BARE_TAB.cellWidth : MAX_EXPANDED_ITEM_WIDTH) + ROW_PAD_H * 2;
  const barOuterWidth = Math.min(availableWidth, contentWidth, maxWidth ?? Infinity);

  // Picker-style tick while the highlight crosses tab boundaries mid-drag.
  // `useHaptics` already no-ops on web, when the optional `expo-haptics` peer
  // is absent, and when a `BloomHapticsProvider` has haptics turned off — so
  // the only decision left here is the caller's own `haptics` prop.
  const tick = useCallback(() => {
    if (haptics) impact('light');
  }, [haptics, impact]);

  // Navigation happens only on release — switching screens live while
  // scrubbing makes the content jump under the finger.
  const selectIndex = useCallback((index: number) => onIndexChange?.(index), [onIndexChange]);

  // Long press is reported through the same shape, and deliberately does NOT
  // select: it is a secondary action on the tab under the finger.
  const longPressIndex = useCallback(
    (index: number) => onIndexLongPress?.(index),
    [onIndexLongPress],
  );
  const hasLongPress = onIndexLongPress !== undefined;

  // Press-in is a hint, reported once per touch from whichever of the two
  // reporters this bar has (see `onIndexPressIn`), never a selection.
  const pressInIndex = useCallback((index: number) => onIndexPressIn?.(index), [onIndexPressIn]);
  const hasPressIn = onIndexPressIn !== undefined;

  // CONTROLLED path: the bar owns the highlight when `activeIndex` is provided,
  // so it tracks the prop even when a consumer renders custom children instead
  // of `TabBarButton`s. Syncing an imperative animation to a controlled prop is
  // a legitimate effect (external-system sync), the same shape `Tabs` uses for
  // its underline. The focus-driven path is handled per-button instead — see
  // `TabBarButtonBody`.
  // DRIVEN path: a pager owns the highlight's position and writes it every
  // frame, so the position is COPIED rather than sprung — a spring chasing a
  // per-frame value lags behind the finger, which is the whole thing this path
  // exists to avoid.
  //
  // `useAnimatedReaction` cannot be called conditionally, so an unsupplied
  // `activeProgress` is stood in for by a shared value nothing ever writes and
  // the reaction returns early. `driven` changing flips the identity of `source`
  // too, and both are in the deps array, so the reaction re-registers either
  // way.
  //
  // Scrubbing still wins: a finger on the BAR is a direct manipulation of the
  // bar and must not be fought by the pager's settle animation.
  // (Deps: see the CRITICAL note below.)
  const idleProgress = useSharedValue(0);
  const driven = activeProgress !== undefined;
  const source = activeProgress ?? idleProgress;
  useAnimatedReaction(
    () => source.value,
    (value) => {
      if (!driven) return;
      if (isDragging.value) return;
      slideIndex.value = value;
    },
    [source, driven, isDragging, slideIndex],
  );

  useEffect(() => {
    if (activeIndex === undefined) return;
    // While scrubbing the finger owns the highlight; never fight it.
    if (isDragging.value) return;
    if (!hasSelection) {
      // Fade out where it stands. `slideIndex` is deliberately left alone: it
      // is the highlight's POSITION, and there is no position that means
      // "nowhere" — springing it to a sentinel would drag the capsule across
      // the bar on its way out, dragging the active tint over every tab it
      // passed. Visibility is the thing that changed, so visibility is the only
      // thing that animates.
      moveSelection(slideIndex, highlightOpacity, null);
      return;
    }
    // Coming back from fully hidden the capsule APPEARS at the new tab instead
    // of travelling to it: a slide says "the selection moved from here to
    // there", and while it was invisible there was no "here" — sliding from the
    // stale index would animate out of a position the user never saw, and would
    // light up every tab in between on the way. Interrupted mid-fade it is
    // still on screen, so from there it slides as it always does.
    //
    // On the DRIVEN path this effect keeps owning visibility and gives up the
    // position: the driver is already writing `slideIndex` every frame, and a
    // spring started here would drag the capsule across the bar between two of
    // its writes.
    moveSelection(slideIndex, highlightOpacity, activeIndex, driven);
  }, [activeIndex, hasSelection, driven, slideIndex, highlightOpacity, isDragging]);

  // Scrubbing: the highlight tracks the finger 1:1 while dragging (no spring —
  // it must feel attached), haptic ticks fire on boundary crossings, and
  // navigation happens only on release. Taps are handled by a Tap gesture
  // racing the pan.
  //
  // THE DETECTOR DOES NOT CONSUME THE PRESS, which this file assumed for a long
  // time. A `Tap` gesture activates on RELEASE, by which point the inner
  // `Pressable` has already fired `onPress`, and RNGH's cancellation of the RN
  // responder comes too late to stop it. Measured on a Pixel 10 Pro: ONE tap
  // produced both, ~600ms apart on a busy JS thread, so every consumer got two
  // selections per tap. `TabBarButtonBody` is where that is resolved.
  const gesture = useMemo(() => {
    if (collapseActive || scrollable) return undefined;
    const indexAtX = (x: number, minimizedValue: number) => {
      'worklet';
      const sideInset = interpolate(
        minimizedValue,
        [0, 1],
        [0, minimizeInset],
        Extrapolation.CLAMP,
      );
      // `event.x` is measured from the left edge of the view the detector is
      // attached to — the animated pill itself, NOT the window and not the wrap
      // around it. Its width is therefore the outer width minus the two
      // animated margins, which is exactly what this computes, constrained or
      // not. (Margins sit outside a view's own box, so x = 0 is the pill's left
      // border edge either way.)
      const barWidth = barOuterWidth - sideInset * 2;
      const itemWidth = (barWidth - ROW_PAD_H * 2) / tabCount;
      // Under RTL the first tab is at the right edge, so distance is measured
      // from there instead.
      const fromStart = rtl ? barWidth - x : x;
      const raw = (fromStart - ROW_PAD_H) / itemWidth - 0.5;
      return Math.min(Math.max(raw, 0), tabCount - 1);
    };

    const pan = Gesture.Pan()
      .activeOffsetX([-6, 6])
      .failOffsetY([-14, 14])
      .onStart((event) => {
        isDragging.value = true;
        // Arming from the no-selection state: a hidden capsule has no position
        // the finger can pick up, so it starts under the finger rather than at
        // the index it faded out on — which would also make the first boundary
        // tick fire against a phantom position. Mid-fade it is still visible,
        // so it keeps the position it is at, exactly as it always has.
        if (highlightOpacity.value === 0) {
          slideIndex.value = indexAtX(event.x, progress.value);
        }
        moveSelection(slideIndex, highlightOpacity, slideIndex.value, true);
        lastTicked.value = Math.round(slideIndex.value);
        // Scrubbing is a deliberate bar interaction — surface the labels.
        setMinimized(minimized, 0);
      })
      .onUpdate((event) => {
        const index = indexAtX(event.x, progress.value);
        slideIndex.value = index;

        const rounded = Math.round(index);
        if (rounded !== lastTicked.value) {
          lastTicked.value = rounded;
          runOnJS(tick)();
        }
      })
      .onFinalize(() => {
        // Fires on failure too (e.g. the touch was a tap) — only act when the
        // pan actually activated, or we'd stomp the tap's navigation.
        if (!isDragging.value) {
          return;
        }
        const rounded = Math.round(slideIndex.value);
        moveSelection(slideIndex, highlightOpacity, rounded);
        runOnJS(selectIndex)(rounded);
        isDragging.value = false;
      });

    const tapBase = Gesture.Tap()
      // Real fingers drift a few points — the default tolerance (~2pt) makes
      // ordinary taps fail. Past 6pt horizontal the pan takes over.
      .maxDistance(16)
      .maxDuration(400);
    // Touch-down, before the race is decided: the one place every real finger
    // on this bar is seen first. Added only for a bar that asked for it.
    const tap = (
      hasPressIn
        ? tapBase.onBegin((event) => {
            runOnJS(pressInIndex)(Math.round(indexAtX(event.x, progress.value)));
          })
        : tapBase
    ).onEnd((event, success) => {
      if (!success) {
        return;
      }
      const index = Math.round(indexAtX(event.x, progress.value));
      // Same rule as the controlled path above: appear at the tapped tab when
      // hidden, slide to it when already on screen.
      //
      // A tap is a discrete writer, so on the DRIVEN path it stands down like
      // the others and the driver carries the highlight to the tapped tab.
      // The scrub is the one gesture that does not: a finger dragging the
      // pill is manipulating the bar itself, not asking for a page.
      moveSelection(slideIndex, highlightOpacity, index, driven);
      setMinimized(minimized, 0);
      runOnJS(selectIndex)(index);
    });

    if (!hasLongPress) return Gesture.Race(pan, tap);

    // Long press: the ONLY path to one, because the detector consumes the
    // bar's touches and a button's inner `Pressable` therefore never sees a
    // real finger (see `TabBarButtonBody`). Added to the race only when a
    // handler was supplied — an always-armed long press would cancel the pan
    // for anyone who rests a finger before scrubbing, and no existing consumer
    // asked for that. It cannot cost a tap either: the tap gesture gives up at
    // 400ms, before this one can activate at 500ms, so the two are never
    // candidates at the same instant. Resolves its index through the same
    // `indexAtX` worklet as tap and pan, so all three agree on the geometry.
    const longPress = Gesture.LongPress()
      .minDuration(LONG_PRESS_MIN_DURATION)
      .onStart((event) => {
        runOnJS(longPressIndex)(Math.round(indexAtX(event.x, progress.value)));
      });

    return Gesture.Race(pan, tap, longPress);
  }, [
    collapseActive,
    scrollable,
    barOuterWidth,
    minimizeInset,
    tabCount,
    selectIndex,
    hasLongPress,
    longPressIndex,
    hasPressIn,
    pressInIndex,
    tick,
    driven,
    isDragging,
    lastTicked,
    slideIndex,
    highlightOpacity,
    minimized,
    progress,
    rtl,
  ]);

  // CRITICAL — every shared value and every scalar a mapper READS must appear
  // in its dependency array. On web WITHOUT the react-native-worklets babel
  // plugin (what every Oxy RN-Web app ships) reanimated cannot auto-detect a
  // worklet's reads, so it drives the mapper off the deps array instead: with a
  // missing or incomplete array the mapper runs ONCE and freezes at the first
  // frame while the shared values keep animating underneath — the bar would
  // never minimize and the highlight would never move, with no error anywhere.
  // Native (plugin present) auto-tracks and ignores the extra deps, so listing
  // them is correct on both platforms. Same rule as `BottomSheetBase` and
  // `ZoomableMediaGallery`. Do NOT strip these.
  // The bar's material: the native lens behind the items where the device has it, else the shared
  // surface. The bar floats over the content, so the window draws its lens.
  const lensFrame = useLensFrame(!bare, BAR_LENS_HOST);
  const barStyle = useAnimatedStyle(() => {
    const height = interpolate(
      progress.value,
      [0, 1],
      [railHeight, MINIMIZED_HEIGHT],
      Extrapolation.CLAMP,
    );
    // Revolut-style: the pill shrinks in both dimensions.
    //
    // Written as the two long-form margins, NEVER as `marginHorizontal`.
    // Reanimated's web path hands a mapper's result to react-native-web's
    // `createReactDOMStyle`, whose `STYLE_SHORT_FORM_EXPANSIONS` map covers
    // `marginInline` but NOT React Native's `marginHorizontal` (verified absent
    // from the whole file in RNW 0.21.2). An unexpanded shorthand is written
    // straight onto the DOM node as `style.marginHorizontal`, which is not a CSS
    // property, so the browser drops it silently: the bar keeps its full width
    // while `highlightStyle` still subtracts `MINIMIZED_INSET` from `barWidth`,
    // leaving the highlight narrower than the tab it sits under. Static styles
    // are unaffected — they take RNW's own StyleSheet path, which does handle
    // the shorthand — so this only bites inside a mapper.
    const inset = interpolate(progress.value, [0, 1], [0, minimizeInset], Extrapolation.CLAMP);
    return { height, marginLeft: inset, marginRight: inset };
  }, [progress, minimizeInset, railHeight]);

  // The capsule shape lives on the surface itself; clipping it with a parent
  // mask would also clip its shadow and rim.
  const shapeStyle = useAnimatedStyle(() => {
    const height = interpolate(
      progress.value,
      [0, 1],
      [railHeight, MINIMIZED_HEIGHT],
      Extrapolation.CLAMP,
    );
    return { borderRadius: height / 2 };
  }, [progress, minimizeInset, railHeight]);

  // One shared highlight that slides between tabs (transform-only → GPU). All
  // geometry derives from shared values, never from layout callbacks.
  const highlightStyle = useAnimatedStyle(() => {
    const barHeight = interpolate(
      progress.value,
      [0, 1],
      [railHeight, MINIMIZED_HEIGHT],
      Extrapolation.CLAMP,
    );
    const height = interpolate(
      progress.value,
      [0, 1],
      [highlightHeight, HIGHLIGHT_MINIMIZED],
      Extrapolation.CLAMP,
    );
    const sideInset = interpolate(progress.value, [0, 1], [0, minimizeInset], Extrapolation.CLAMP);
    // Same `barOuterWidth` the scrub worklet resolves an index from — see the
    // note where it is computed.
    const barWidth = barOuterWidth - sideInset * 2;
    const itemWidth = (barWidth - ROW_PAD_H * 2) / tabCount;
    const width = bare ? Math.min(itemWidth, BARE_TAB.highlightWidth) : itemWidth;
    return {
      height,
      width,
      borderRadius: height / 2,
      top: (barHeight - height) / 2,
      // With no selection there is nothing to highlight, and the capsule has to
      // stop being drawn: `slideIndex` is a position in tab units, so an
      // out-of-range one is a real place — one item-width to the LEFT of the
      // first tab, i.e. half outside the pill — not an absence.
      opacity: IS_WEB ? 1 : highlightOpacity.value,
      transform: [
        { translateX: dir * (ROW_PAD_H + itemWidth * slideIndex.value + (itemWidth - width) / 2) },
      ],
    };
  }, [
    progress,
    slideIndex,
    highlightOpacity,
    barOuterWidth,
    tabCount,
    minimizeInset,
    dir,
    bare,
    railHeight,
    highlightHeight,
  ]);

  // Flex owns the folding highlight just as it owns the destination cells.
  // No measured positions or React render is needed during the motion.
  const leadingFoldStyle = useAnimatedStyle(
    () => ({
      flexGrow: Math.max(0, activeIndex ?? 0) * (1 - Math.min(1, Math.max(0, progress.value))),
    }),
    [activeIndex, progress],
  );
  const trailingFoldStyle = useAnimatedStyle(
    () => ({
      flexGrow:
        Math.max(0, tabCount - (activeIndex ?? 0) - 1) *
        (1 - Math.min(1, Math.max(0, progress.value))),
    }),
    [activeIndex, tabCount, progress],
  );
  const foldingRowStyle = useAnimatedStyle(
    () => ({
      paddingLeft: ROW_PAD_H * (1 - Math.min(1, Math.max(0, progress.value))),
      paddingRight: ROW_PAD_H * (1 - Math.min(1, Math.max(0, progress.value))),
    }),
    [progress],
  );
  const foldingHighlightStyle = useAnimatedStyle(
    () => ({
      height: interpolate(
        progress.value,
        [0, 1],
        [highlightHeight, HIGHLIGHT_MINIMIZED],
        Extrapolation.CLAMP,
      ),
    }),
    [progress, highlightHeight],
  );

  // Shared with `useTabBarFootprint`, so a consumer accounting for the bar in
  // its own layout can never drift from where the bar actually sits.
  const bottomOffset = embedded
    ? 0
    : windowEdgeGap(insets.bottom) + (bare ? BARE_TAB.bottomGap : 0);

  // Publish what the bar occupies so anything else at this edge stacks above it
  // rather than behind it. Same number `useTabBarFootprint` reports, derived from
  // the same two values, so a consumer reading either can never disagree with
  // where the bar actually sits. The EXPANDED height on purpose: the bar
  // minimizes on scroll and re-expands, so claiming the minimized height would
  // drop a FAB onto the pill the moment the user scrolled back up.
  useClaimBottomEdge(embedded ? 0 : bottomOffset + railHeight);

  // How centring and the animated inset compose: centring is STATIC and belongs
  // to the wrap, the inset stays ANIMATED on the pill inside it. The wrap is
  // centred once by layout at a definite width, and the pill's two equal
  // margins keep it centred within that wrap at every point of the minimize
  // animation — neither has to know about the other. Centring the animated view
  // itself would instead mean `alignSelf: 'center'` on a node with no width of
  // its own (its width comes from those margins), which Yoga then sizes from its
  // CONTENT rather than from the constraint.
  //
  // A full-width bar can keep the stretch layout. A bar made narrower by its
  // item count or by `maxWidth` gets one definite centred width so layout,
  // highlight geometry and hit-testing all share the same coordinate space.
  const constrainedWrapStyle: ViewStyle | null =
    collapseActive || barOuterWidth === availableWidth
      ? null
      : { width: barOuterWidth, alignSelf: 'center' };
  const barContext = useMemo(
    () => ({
      bare,
      scrollable: scrollable || collapseActive,
      collapseActive,
      expand,
      progress,
      slideIndex,
      highlightOpacity,
      isDragging,
      theme,
      paintTheme: recipe.paint.theme,
      activeIndex,
      driven,
      selectIndex,
      longPressIndex: onIndexLongPress ? longPressIndex : undefined,
      pressInIndex: onIndexPressIn ? pressInIndex : undefined,
    }),
    [
      bare,
      scrollable,
      collapseActive,
      expand,
      progress,
      slideIndex,
      highlightOpacity,
      isDragging,
      theme,
      activeIndex,
      driven,
      selectIndex,
      onIndexLongPress,
      longPressIndex,
      onIndexPressIn,
      pressInIndex,
      recipe.paint.theme,
    ],
  );

  const barContent = (
    <>
      {collapseActive ? (
        <View
          pointerEvents="none"
          style={[
            StyleSheet.absoluteFill,
            { flexDirection: 'row', alignItems: 'center', paddingHorizontal: ROW_PAD_H },
          ]}
        >
          <Animated.View style={[{ flexBasis: 0 }, leadingFoldStyle]} />
          <Animated.View
            style={[
              { flexGrow: 1, flexBasis: 0, borderRadius: borderRadius.full },
              foldingHighlightStyle,
            ]}
          >
            <View style={bare ? styles.bareFoldHighlight : StyleSheet.absoluteFill}>
              <SurfacePaint
                fill={recipe.paint.theme.highlight}
                radius={borderRadius.full}
                composite
                backing={publishedFill}
              />
            </View>
          </Animated.View>
          <Animated.View style={[{ flexBasis: 0 }, trailingFoldStyle]} />
        </View>
      ) : (
        <Animated.View style={[styles.highlight, highlightStyle]}>
          <SurfacePaint
            fill={recipe.paint.theme.highlight}
            radius={borderRadius.full}
            composite
            backing={publishedFill}
            presence={IS_WEB ? (highlightPresent ? 1 : 0) : undefined}
            presenceMs={SELECTION_FADE.duration}
          />
        </Animated.View>
      )}
      <Animated.View
        collapsable={false}
        accessibilityRole="tablist"
        style={[
          styles.itemRow,
          collapseActive ? [{ alignItems: 'stretch' }, foldingRowStyle] : undefined,
        ]}
      >
        {bare ? (
          <BarContext.Provider value={barContext}>{children}</BarContext.Provider>
        ) : (
          <SurfaceLevelProvider
            level={layer.level}
            fill={publishedFill}
            fillModes={{
              light: recipe.light.material.publishedFill,
              dark: recipe.dark.material.publishedFill,
              resolvePreset: (preset, mode) =>
                recipe.resolvePreset(preset, mode).material.publishedFill,
            }}
          >
            <BarContext.Provider value={barContext}>{children}</BarContext.Provider>
          </SurfaceLevelProvider>
        )}
      </Animated.View>
    </>
  );
  return (
    <View
      {...viewProps}
      {...dirProps}
      onLayout={(event) => {
        if (!collapseActive) setContainerWidth(event.nativeEvent.layout.width);
        onLayout?.(event);
      }}
      style={[[embedded ? { width: '100%' } : styles.root, style], pointerEventsStyle('box-none')]}
    >
      {recipe.sheet}
      {/* Progressive blur rising from the screen's bottom edge behind the pill.
          Rendered CONDITIONALLY, and as nothing at all when off: the band is
          full-bleed and 122pt tall at a zero bottom inset, so it blurs whatever
          a screen floats near the bottom edge (a scrubber, a FAB), and leaving
          an empty absolutely-positioned view behind would keep a node — and a
          rect — that exists to do nothing. Stays full-bleed under `maxWidth`:
          it is the screen-edge scrim content dissolves into, not part of the
          pill. */}
      {!transparentEdge && !embedded && blur !== false && (
        <Blur
          direction="bottom"
          intensity={typeof blur === 'object' ? blur.intensity : undefined}
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: bottomOffset + railHeight + BLUR_BLEED,
          }}
        />
      )}
      <View
        style={[
          [
            embedded ? undefined : styles.barWrap,
            { marginBottom: bottomOffset },
            constrainedWrapStyle,
          ],
          pointerEventsStyle('box-none'),
        ]}
      >
        <OptionalGesture enabled={!scrollable && !collapseActive} gesture={gesture}>
          <Animated.View
            style={[
              barStyle,
              bare ? undefined : surfaceFillVars(recipe.paint.material.publishedFill),
            ]}
          >
            {bare ? (
              barContent
            ) : lensFrame.lens ? (
              withLens(lensFrame, <View style={styles.lensContent}>{barContent}</View>, {
                jelly: BAR_JELLY,
                floating: true,
              })
            ) : (
              <>
                <TabBarSurface
                  theme={theme}
                  paintFill={recipe.paint.material.paintFill}
                  style={shapeStyle}
                />
                {barContent}
              </>
            )}
          </Animated.View>
        </OptionalGesture>
      </View>
    </View>
  );
}

interface TabBarButtonBodyProps extends TabBarButtonProps {
  Glyph: ComponentType<TabBarGlyphProps>;
}

/** One tab trigger: icon + label that fades out when the bar minimizes. */
/** Stable identity: a new array each render would re-send the actions to the OS. */
const ACTIVATE_ACTIONS = [{ name: 'activate' as const }];

function ScrubTitle({ label, index, bar }: { label: string; index: number; bar: BarContextValue }) {
  const { isDragging, slideIndex } = bar;
  const colors = useThemePaint();
  const visible = useAnimatedStyle(
    () => ({
      opacity: isDragging.value && Math.round(slideIndex.value) === index ? 1 : 0,
    }),
    [isDragging, slideIndex, index],
  );
  return (
    <Animated.View
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[styles.scrubTitle, visible]}
    >
      <Text
        numberOfLines={1}
        style={[styles.scrubTitleText, { backgroundColor: colors.text, color: colors.background }]}
      >
        {label}
      </Text>
    </Animated.View>
  );
}

function TabBarButtonBody({
  Glyph,
  item,
  index,
  isFocused,
  onPress,
  style,
  ...pressableProps
}: TabBarButtonBodyProps) {
  const minimized = useMinimizeState();
  const bar = useContext(BarContext);
  const progress = bar?.progress ?? minimized.progress;
  // Resolved outside the bar too, so a standalone button still themes itself.
  const standaloneTheme = useTabBarTheme();
  const theme = bar?.theme ?? standaloneTheme;
  const colors = useThemePaint();
  const paintTheme = bar?.paintTheme ?? resolveTabBarTheme(colors);
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    hydratedSnapshot,
    serverHydrationSnapshot,
  );
  const slideIndex = bar?.slideIndex;
  const highlightOpacity = bar?.highlightOpacity;
  // The two paths meet here: an explicit `isFocused` (router adapter) wins;
  // otherwise focus comes from the bar's controlled `activeIndex`.
  const focused = isFocused ?? bar?.activeIndex === index;
  const collapseActive = bar?.collapseActive ?? false;
  const buttonRef = useRef<React.ComponentRef<typeof Pressable>>(null);
  const [folded, setFolded] = useState(() => collapseActive && !focused && progress.value > 0.5);
  useAnimatedReaction(
    () => collapseActive && !focused && progress.value > 0.5,
    (next, previous) => {
      if (next !== previous) runOnJS(setFolded)(next);
    },
    [collapseActive, focused, progress, setFolded],
  );
  useEffect(() => {
    if (!IS_WEB || !buttonRef.current) return;
    const button = buttonRef.current as unknown as HTMLElement;
    if (folded && button.contains(document.activeElement))
      button
        .closest('[role="tablist"]')
        ?.querySelector<HTMLElement>('[aria-selected="true"]')
        ?.focus();
    button.inert = folded;
  }, [folded]);
  const foldStyle = useAnimatedStyle(() => {
    const amount = collapseActive && !focused ? Math.min(1, Math.max(0, progress.value)) : 0;
    return { flexGrow: 1 - amount, opacity: 1 - amount };
  }, [collapseActive, focused, progress]);

  // FOCUS-DRIVEN path only. Covers programmatic navigation too (deep links,
  // back gestures) — the trigger re-renders focused and the highlight follows.
  // While scrubbing, the finger owns the highlight; never fight it with a
  // spring. On the controlled path the BAR drives the highlight instead, so
  // this stays out of the way to avoid two writers on one shared value.
  useEffect(() => {
    if (isFocused === undefined || !isFocused || !bar) return;
    if (bar.isDragging.value) return;
    // A driver owns the position — see `TabBarProps.activeProgress`. It is
    // already tracking this same focus change; springing from here as well would
    // be a second writer on one shared value.
    if (bar.driven) return;
    moveSelection(bar.slideIndex, bar.highlightOpacity, index);
  }, [isFocused, index, bar]);

  // Tint follows the sliding highlight, not navigation focus: whatever the pill
  // is over lights up — live while scrubbing, traveling on taps. Without a bar
  // there is nothing to follow, so it falls back to plain focus.
  //
  // Scaled by the highlight's own visibility, so a bar with NO selection leaves
  // nothing lit: distance alone would keep the tab the capsule faded out on
  // fully tinted, which is the same bug as a stray capsule wearing a different
  // hat — a tab that looks selected while nothing is.
  // (Deps: see the CRITICAL note in `TabBarBody`.)
  const activeGlyphStyle = useAnimatedStyle(() => {
    if (!slideIndex || !highlightOpacity) return { opacity: focused ? 1 : 0 };
    const proximity = 1 - Math.min(Math.abs(slideIndex.value - index), 1);
    return { opacity: highlightOpacity.value * proximity };
  }, [slideIndex, highlightOpacity, index, focused]);

  const labelStyle = useAnimatedStyle(() => {
    const opacity = interpolate(progress.value, [0, 0.4], [1, 0], Extrapolation.CLAMP);
    if (!slideIndex || !highlightOpacity) {
      return { opacity, color: focused ? theme.activeTint : theme.inactiveTint };
    }
    // Same quantity as the glyph crossfade above, so a label can never disagree
    // with the icon it sits under.
    const proximity = 1 - Math.min(Math.abs(slideIndex.value - index), 1);
    return {
      opacity,
      color: interpolateColor(
        highlightOpacity.value * proximity,
        [0, 1],
        [theme.inactiveTint, theme.activeTint],
      ),
    };
  }, [progress, slideIndex, highlightOpacity, index, focused, theme]);

  // Height is animated EXPLICITLY (not derived from children) so the icon stays
  // perfectly centered every frame — layout-driven sizing lags a frame behind
  // UI-thread animation.
  const bareButton = bar?.bare === true;
  const boxStyle = useAnimatedStyle(
    () => ({
      height: interpolate(
        progress.value,
        [0, 1],
        [bareButton ? BARE_TAB.highlightHeight : HIGHLIGHT_EXPANDED, HIGHLIGHT_MINIMIZED],
        Extrapolation.CLAMP,
      ),
      // The icon and label centred in the expanded pill, the icon alone in the minimized one.
      paddingTop: interpolate(
        progress.value,
        [0, 1],
        [ITEM_PAD_V_EXPANDED, ITEM_PAD_V],
        Extrapolation.CLAMP,
      ),
    }),
    [progress, bareButton],
  );

  return (
    <AnimatedPressable
      ref={buttonRef}
      // Accessibility defaults come BEFORE the spread so an explicit prop — or
      // one injected by a router trigger — still wins.
      accessibilityRole="tab"
      accessibilityElementsHidden={folded}
      importantForAccessibility={folded ? 'no-hide-descendants' : 'auto'}
      aria-hidden={folded}
      tabIndex={folded ? -1 : undefined}
      pointerEvents={folded ? 'none' : 'auto'}
      // `aria-selected` is the state ARIA defines for `role="tab"`, and the one
      // spelling both platforms read: react-native-web ignores
      // `accessibilityState`, React Native folds `aria-selected` into it.
      aria-selected={focused}
      accessibilityLabel={item.label}
      onLongPress={
        collapseActive && bar?.longPressIndex ? () => bar.longPressIndex?.(index) : undefined
      }
      delayLongPress={LONG_PRESS_MIN_DURATION}
      {...pressableProps}
      // A bar without the scrub gesture (scrollable, folding) has no touch-down
      // of its own, so its buttons report press-in; with the gesture, its
      // `onBegin` does, and reporting here too would say it twice.
      onPressIn={
        bar?.pressInIndex && bar.scrollable
          ? (event) => {
              bar.pressInIndex?.(index);
              pressableProps.onPressIn?.(event);
            }
          : pressableProps.onPressIn
      }
      // ASSISTIVE TECHNOLOGY, on native, is the one activation the bar's gesture
      // cannot see: TalkBack and VoiceOver activate a view without ever
      // producing a touch, so the `Tap` gesture never runs and the selection has
      // to come from here.
      accessibilityActions={ACTIVATE_ACTIONS}
      onAccessibilityAction={(event) => {
        if (event.nativeEvent.actionName !== 'activate') return;
        if (collapseActive && progress.value > 0.5) {
          bar?.expand();
          return;
        }
        if (isFocused === undefined) bar?.selectIndex(index);
      }}
      onPress={(event) => {
        if (collapseActive && progress.value > 0.5) {
          bar?.expand();
          return;
        }
        // Fires for keyboard and assistive-technology activation, and on
        // Android and web also for the pointer taps the gesture reports.
        if (bar) {
          // Appear at the tab when hidden, slide to it when visible — the same
          // rule the tap gesture and the controlled path follow. Skipped on the
          // driven path, where the position belongs to the driver and this
          // press will reach it as an ordinary selection.
          moveSelection(bar.slideIndex, bar.highlightOpacity, index, bar.driven);
        }
        setMinimized(minimized, 0);
        // A tap the bar's gesture already reported is not reported again
        // (`gestureReportedPress`). A scrollable bar has no gesture, so its
        // presses are the only reporter.
        const reported = bar != null && !bar.scrollable && gestureReportedPress(event);
        // Controlled path only. On the focus-driven path the trigger's own
        // `onPress` below performs the navigation, so reporting the selection
        // here as well would navigate twice.
        if (isFocused === undefined && !reported) bar?.selectIndex(index);
        // The trigger's `onPress` is for what the gesture cannot see (keyboard,
        // assistive technology). On web a pointer click has already navigated
        // through `onIndexChange`, so it stands down. Android keeps calling it:
        // a press there cannot tell a touch from a keyboard or D-pad, and
        // dropping it would strand keyboard navigation.
        if (!(reported && Platform.OS === 'web')) onPress?.(event);
      }}
      // `Pressable`'s `style` also accepts a function of the press state; both
      // forms are composed on top of the flex-share base so a caller can tint
      // or scale a tab on press without losing the layout.
      style={
        typeof style === 'function'
          ? (state: PressableStateCallbackType) => [
              styles.button,
              bar?.bare && styles.bareButton,
              style(state),
              collapseActive ? foldStyle : undefined,
            ]
          : [
              styles.button,
              bar?.bare && styles.bareButton,
              style,
              collapseActive ? foldStyle : undefined,
            ]
      }
    >
      {bar?.bare && <ScrubTitle bar={bar} label={item.label} index={index} />}
      <Animated.View style={[styles.itemBox, boxStyle, bar?.bare && styles.iconOnly]}>
        {/* Inactive glyph underneath, active glyph crossfading on top. `active`
            tells each layer which one it is, so an item with an `activeIcon`
            crossfades between two different nodes and not just two tints. */}
        <View>
          <Glyph item={item} tint={paintTheme.inactiveTint} size={ICON_SIZE} active={false} />
          <Animated.View style={[StyleSheet.absoluteFill, styles.glyphLayer, activeGlyphStyle]}>
            <Glyph item={item} tint={paintTheme.activeTint} size={ICON_SIZE} active />
          </Animated.View>
        </View>
        {/* Fades out and is clipped by the shrinking box — no layout anim. */}
        {!bar?.bare && (
          <Animated.Text
            numberOfLines={1}
            style={[
              styles.label,
              labelStyle,
              Platform.OS === 'web' && !hydrated
                ? { color: focused ? paintTheme.activeTint : paintTheme.inactiveTint }
                : undefined,
            ]}
          >
            {item.label}
          </Animated.Text>
        )}
      </Animated.View>
    </AnimatedPressable>
  );
}

/**
 * Bind the platform `Blur` to the shared body, once per entry module. The returned component is created at module scope, so its identity is
 * stable across renders. `index.ts` binds the native/neutral piece and
 * `index.web.tsx` binds the web piece explicitly — the same split
 * `BottomSheet` makes with its `Shell`.
 */
export function createTabBar(Blur: ComponentType<ProgressiveBlurProps>) {
  const TabBar = (props: TabBarProps) => <TabBarBody {...props} Blur={Blur} />;
  TabBar.displayName = 'TabBar';
  return TabBar;
}

/** Bind the platform `Glyph` to the shared button body. See `createTabBar`. */
export function createTabBarButton(Glyph: ComponentType<TabBarGlyphProps>) {
  const TabBarButton = (props: TabBarButtonProps) => <TabBarButtonBody {...props} Glyph={Glyph} />;
  TabBarButton.displayName = 'TabBarButton';
  return TabBarButton;
}

const styles = StyleSheet.create({
  lensContent: { flex: 1 },
  root: {
    // The shared compiled pointer stylesheet keeps the bar's gaps transparent
    // to input while its children stay interactive, without deprecated props.
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
  },
  barWrap: {
    marginHorizontal: BAR_MARGIN,
  },
  highlight: {
    position: 'absolute',
    // The START edge: the translate above runs from it, signed by direction.
    insetInlineStart: 0,
    ...surfaceStyle(SURFACE_SHAPES.capsule),
  },
  itemRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: ROW_PAD_H,
  },
  button: {
    flex: 1,
    minWidth: 0,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bareFoldHighlight: {
    width: '100%',
    maxWidth: BARE_TAB.highlightWidth,
    alignSelf: 'center',
    height: '100%',
  },
  bareButton: { overflow: 'visible', alignSelf: 'stretch' },
  iconOnly: { paddingTop: 0, justifyContent: 'center' },
  scrubTitle: {
    position: 'absolute',
    bottom: '100%',
    marginBottom: 8,
    width: 160,
    alignItems: 'center',
  },
  scrubTitleText: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 16,
    overflow: 'hidden',
    fontSize: 13,
    fontWeight: '600',
  },
  itemBox: {
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingTop: ITEM_PAD_V_EXPANDED,
    overflow: 'hidden',
  },
  glyphLayer: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: LABEL_FONT_SIZE,
    fontWeight: '600',
    marginTop: ITEM_GAP,
  },
});
