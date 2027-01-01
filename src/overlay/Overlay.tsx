import { IS_WEB } from '../styles/platform';
import { BloomScope } from '../appearance/BloomScope';
import { pointerEventsStyle } from '../styles/pointer-events';
import { ScreenScope } from '../layout/screen-scope';
/**
 * The shared plumbing every portaled surface needs: an interactive ROOT and a
 * press-to-dismiss BACKDROP. Dialog, BottomSheet, the image gallery, menus and
 * toasts each used to hand-roll both, and each one got the web contract subtly
 * wrong in its own way — and looked different while doing it (the image viewer
 * blurred, everything else only dimmed).
 *
 * ## The contract these two components encode
 *
 * Bloom's web `Portal` renders into `#bloom-portal-root`, which is
 * `position: fixed; inset: 0; pointer-events: none` — an idle portal must let
 * clicks reach the app underneath. `pointer-events` INHERITS in CSS, so every
 * portaled descendant starts out click-through and has to opt back in.
 *
 * The opt-in only works through the `pointerEvents` **prop**. Passing it inside
 * a `style` object (`style={{ pointerEvents: 'box-none' }}`) does NOT reach the
 * DOM: react-native-web resolves the RN-only `box-none`/`box-only` values in
 * `createDOMProps`, mapping the PROP onto its own class pair
 * (`self { none !important }` + `> * { auto }`), while a style-object value is
 * not valid CSS and is dropped. `pointerEvents: 'auto'`/`'none'` do survive as
 * styles, which is what makes this so easy to get wrong — the two RN-only
 * values silently do nothing. The symptom is brutal and silent: the whole
 * surface — backdrop AND panel — renders perfectly and is completely
 * click-through. Backdrop taps don't dismiss, buttons don't press, and the
 * clicks land on whatever is behind the overlay (so a tap "through" a viewer
 * navigates the page underneath). Only keyboard paths (Escape) keep working,
 * which is what makes it look like a dismissal bug rather than a hit-testing
 * one.
 *
 * A backdrop also only dismisses what is actually ON TOP of it: a full-screen
 * layer rendered ABOVE the backdrop (a pager, a zoom container) receives the
 * press first and swallows it. Either that layer opts out (`pointerEvents
 *="box-none"`) or it owns the dismiss itself — the backdrop being present is
 * not enough.
 *
 * EXPO/EXPO-ROUTER APPS ONLY for `BloomProvider` — see `src/provider`; these
 * two components are universal.
 *
 * Use `<OverlayRoot>` for the surface's outermost node and `<Backdrop>` for its
 * dimming layer; do not re-implement either with raw `View`s.
 */
import { createContext, memo, useContext, useMemo } from 'react';
import { BlurView } from 'expo-blur';

import { useIsRtl } from '../hooks/use-is-rtl';
import { backdropDimStyle, blurTintColor, clampBackdropNumber } from './backdrop-paint';
import { useReducedTransparency } from '../theme/reduced-transparency';
import { useWindowedBlurTarget } from '../blur/blur-target';
import {
  Platform,
  Pressable,
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';

import { WEB_POSITION_FIXED } from '../styles/web-view-style';
import { SurfaceLevelProvider } from '../styles/surface-levels';
import { layerForRank, type OverlayLayer } from './stack';
import { useHardwareBack } from './use-hardware-back';
import { useModalOverlayRegistration } from './use-modal-overlay-active';
import { useOverlayLayer } from './use-overlay-layer';
import type { OverlayRootProps, BackdropProps } from './types';
import { useCommonMessages } from '../locale/common-messages';

const AnimatedBlurView = Animated.createAnimatedComponent(BlurView);

/**
 * The z-indices of the nearest enclosing `OverlayRoot`. Descendants that order
 * themselves within a surface (a dialog's panel above its own backdrop) read
 * this instead of picking their own numbers.
 *
 * The default is the first rank rather than 0, so a surface part rendered
 * outside any `OverlayRoot` still lands in the overlay band instead of behind
 * the app.
 */
const OverlayLayerContext = createContext<OverlayLayer>(layerForRank(1));
OverlayLayerContext.displayName = 'BloomOverlayLayerContext';

/** Z-indices of the enclosing overlay surface. See `OverlayRoot`. */
export function useOverlayLayerContext(): OverlayLayer {
  return useContext(OverlayLayerContext);
}

/**
 * One blur radius for every Bloom overlay. Surfaces differ in what they show,
 * not in how the app behind them recedes.
 */
export const BACKDROP_BLUR_INTENSITY = 80;
/**
 * Extra dim laid OVER the blur. The blur already paints its own tint wash
 * (`rgba(25,25,25,~0.62)` at the intensity above), so this is what takes the
 * total to roughly 0.72 — dark enough to read a panel against, still clearly
 * see-through. Every surface uses this one value: with each of them picking its
 * own, menus landed at ~0.83 and read as solid black next to the image viewer's
 * ~0.72.
 */
export const BACKDROP_DIM_OPACITY = 0.28;

/**
 * Outermost node of a portaled surface. Three jobs:
 *
 *  - Fills the viewport.
 *  - Re-enables pointer events for its own children while empty gaps stay
 *    click-through (`box-none`), so a surface that only covers part of the
 *    screen never steals clicks from the app behind it.
 *  - Takes this surface's place in the overlay stack, so a surface opened later
 *    paints above one opened earlier (see `./stack.ts`).
 *
 * Because the rank is taken on MOUNT, this must be rendered inside whatever
 * guard makes the surface appear (`if (!isOpen) return null`), which is where
 * every Bloom surface already puts it. Descendants that need to order
 * themselves within the surface read `useOverlayLayerContext()`.
 */
export function OverlayRoot({
  children,
  style,
  testID,
  zIndex,
  onRequestClose,
  modal = false,
  inheritBottomEdge = false,
}: OverlayRootProps) {
  // On the root rather than in each surface: every portaled surface mounts one
  // inside its open guard, so this is the one place that cannot be forgotten.
  // The gallery once forgot it and Android back finished the whole activity.
  useHardwareBack(onRequestClose);
  // Split into two components rather than branching on the hook: a pinned root
  // must not CONSUME a rank either. The toast host is pinned and mounts for the
  // whole life of the app, so holding a rank would keep the live set permanently
  // non-empty — the counter would never reset and depths would climb for the
  // rest of the session.
  return zIndex === undefined ? (
    <StackedOverlayRoot
      style={style}
      testID={testID}
      modal={modal}
      inheritBottomEdge={inheritBottomEdge}
    >
      <BloomScope controlDensity="default">{children}</BloomScope>
    </StackedOverlayRoot>
  ) : (
    <PinnedOverlayRoot
      zIndex={zIndex}
      style={style}
      testID={testID}
      modal={modal}
      inheritBottomEdge={inheritBottomEdge}
    >
      <BloomScope controlDensity="default">{children}</BloomScope>
    </PinnedOverlayRoot>
  );
}

type OverlayRootViewProps = Pick<OverlayRootProps, 'children' | 'style' | 'testID'> & {
  modal: boolean;
  inheritBottomEdge: boolean;
};

function StackedOverlayRoot(props: OverlayRootViewProps) {
  const layer = useOverlayLayer();
  return <OverlayRootView {...props} layer={layer} />;
}

function PinnedOverlayRoot({ zIndex, ...props }: OverlayRootViewProps & { zIndex: number }) {
  // Outside the stack, so descendants must not read stack depths from it
  // either — every slot is the pinned depth.
  const layer = useMemo(() => ({ root: zIndex, backdrop: zIndex, surface: zIndex }), [zIndex]);
  return <OverlayRootView {...props} layer={layer} />;
}

function OverlayRootView({
  children,
  style,
  testID,
  layer,
  modal,
  inheritBottomEdge,
}: OverlayRootViewProps & { layer: OverlayLayer }) {
  // Android cannot confine TalkBack from this side of the outlet — the app's
  // `OverlayInertBoundary` hides the content once it hears a modal is open.
  useModalOverlayRegistration(modal);
  return (
    <OverlayLayerContext.Provider value={layer}>
      {/* `pointerEvents` stays a PROP: react-native-web resolves the RN-only
          `box-none` from the prop path only, and as a style entry it is silently
          dropped — which makes the whole portaled surface click-through.
          `accessibilityViewIsModal` sits HERE, not on the panel: iOS hides only
          the modal view's SIBLINGS, and at the native outlet this root is the
          sibling of the app content, where the panel is not. */}
      <View
        accessibilityViewIsModal={modal && Platform.OS !== 'web' ? true : undefined}
        style={[[styles.root, { zIndex: layer.root }, style], pointerEventsStyle('box-none')]}
        testID={testID}
      >
        {/*
          A portaled surface starts a NEW painting context: what is behind it is
          never whatever painted the control that opened it. React context flows
          through a portal even though the DOM does not, so without this reset a
          dialog opened from inside a `ContentPanel` inherited "I am on a card"
          and painted itself differently from the same dialog opened from a bare
          screen — the surface deciding its colours from where its TRIGGER lives.

          This publishes the RUNG ALONE, with no `fill`, and that is the honest
          shape of what an `OverlayRoot` knows. It paints nothing itself — it is
          a transparent, `box-none` full-screen layer — so it has no colour to
          report; what it can say truthfully is "you are not on the surface your
          trigger was on". Level 0 is the assumption that costs least when
          nothing better arrives: the page rung, which is what every unwrapped
          consumer already assumed and what the plain overlay bodies do paint.

          The surfaces that DO know their colour say so inside this root, and
          being nested here is what makes each of those an absolute claim rather
          than a step off an ancestor it cannot see:

            `dialog/Dialog`            level 0, fill `theme.colors.background`
            `bottom-sheet/…Base`       level 0, fill `theme.colors.background`
            `floating/FloatingPanel`   level 1 — the menu/popover surface

        */}
        {/* A fresh bottom edge as well, unless the surface floats beside what
            the app parks there rather than over it (`inheritBottomEdge`). */}
        <ScreenScope inheritBottomEdge={inheritBottomEdge}>
          <SurfaceLevelProvider level={0}>{children}</SurfaceLevelProvider>
        </ScreenScope>
      </View>
    </OverlayLayerContext.Provider>
  );
}

OverlayRoot.displayName = 'OverlayRoot';

interface BackdropLayerProps {
  /**
   * The Android blur target, or `undefined` when this surface may not use one.
   * Resolved ONCE in `Backdrop` and passed down, so both layer variants make
   * the identical decision — see `blur/blur-target.tsx` for why a surface in
   * the app's own window must not receive it.
   */
  blurTarget?: ReturnType<typeof useWindowedBlurTarget>;
  /**
   * Transparency is reduced: the blur layer is its tint alone, a plain view
   * with nothing blurred under it (`blurTintColor`), under the same dim.
   */
  reduced: boolean;
  blurIntensity: number;
  blurTint: 'light' | 'dark' | 'default';
  dimStyle: ViewStyle;
  dimOpacity: number;
  /** Opacity the caller asked for, already lifted off the press target. */
  staticOpacity: number;
  layerStyle?: StyleProp<ViewStyle>;
}

/**
 * Layers fading under a shared value. Reanimated owns the opacity on both, so
 * the fade runs off the JS thread and the caller never has to animate an
 * ancestor (which would erase the blur — see `BackdropProps['style']`).
 */
function AnimatedBackdropLayers({
  blurTarget,
  reduced,
  progress,
  blurIntensity,
  blurTint,
  dimStyle,
  dimOpacity,
  staticOpacity,
  layerStyle,
}: BackdropLayerProps & { progress: SharedValue<number> }) {
  // The fade lives on each LAYER, never on their shared ancestor.
  const blurFade = useAnimatedStyle(
    () => ({ opacity: progress.value * staticOpacity }),
    IS_WEB ? [progress, staticOpacity] : undefined,
  );
  const dimFade = useAnimatedStyle(
    () => ({ opacity: progress.value * staticOpacity * dimOpacity }),
    IS_WEB ? [progress, staticOpacity, dimOpacity] : undefined,
  );

  return (
    <>
      {blurIntensity > 0 && reduced ? (
        <Animated.View
          style={[
            [
              StyleSheet.absoluteFill,
              { backgroundColor: blurTintColor(blurTint, blurIntensity) },
              layerStyle,
              blurFade,
            ],
            pointerEventsStyle('none'),
          ]}
        />
      ) : blurIntensity > 0 ? (
        <AnimatedBlurView
          intensity={blurIntensity}
          tint={blurTint}
          // A blur method ONLY alongside a target. Without one expo-blur
          // falls back to "none" and warns twice per mount, and WITH one in the
          // wrong window it segfaults — so the two props travel together or not
          // at all. `blur/blur-target.tsx` is what guarantees this is
          // `undefined` anywhere it would be unsafe.
          {...(blurTarget ? { blurMethod: 'dimezisBlurView' as const, blurTarget } : null)}
          style={[[StyleSheet.absoluteFill, layerStyle, blurFade], pointerEventsStyle('none')]}
        />
      ) : null}
      <Animated.View
        style={[
          [StyleSheet.absoluteFill, dimStyle, layerStyle, dimFade],
          pointerEventsStyle('none'),
        ]}
      />
    </>
  );
}

/**
 * Layers with no shared value driving them: the opacity is whatever the caller
 * asked for, and a caller that still wants movement hands a CSS transition down
 * through `layerStyle` — which is exactly what the web side sheet does, flipping
 * its own `opacity` between 0 and 1 and letting the browser interpolate.
 *
 * These MUST stay plain, non-reanimated components. On web, an animated
 * component whose style carries `transitionProperty` is routed through
 * reanimated's CSS transitions manager, which assigns straight into
 * `element.style` — where `element` is whatever ref the wrapped component
 * exposes. expo-blur's web `BlurView` exposes a `useImperativeHandle` object
 * carrying only `setNativeProps`, so there is no `.style` on it and opening the
 * surface throws `Cannot set properties of undefined (setting
 * 'transitionProperty')`. A plain layer puts the transition on the DOM node
 * itself, which is both where it belongs and the only place it works.
 */
function StaticBackdropLayers({
  blurTarget,
  reduced,
  blurIntensity,
  blurTint,
  dimStyle,
  dimOpacity,
  staticOpacity,
  layerStyle,
}: BackdropLayerProps) {
  return (
    <>
      {blurIntensity > 0 && reduced ? (
        <View
          style={[
            [
              StyleSheet.absoluteFill,
              { backgroundColor: blurTintColor(blurTint, blurIntensity) },
              layerStyle,
              { opacity: staticOpacity },
            ],
            pointerEventsStyle('none'),
          ]}
        />
      ) : blurIntensity > 0 ? (
        <BlurView
          intensity={blurIntensity}
          tint={blurTint}
          // Blur method and target travel together — see the animated pair.
          {...(blurTarget ? { blurMethod: 'dimezisBlurView' as const, blurTarget } : null)}
          // Opacity last, as in the animated pair: the level this component
          // resolved wins over anything `layerStyle` happens to carry.
          style={[
            [StyleSheet.absoluteFill, layerStyle, { opacity: staticOpacity }],
            pointerEventsStyle('none'),
          ]}
        />
      ) : null}
      <View
        style={[
          [StyleSheet.absoluteFill, dimStyle, layerStyle, { opacity: staticOpacity * dimOpacity }],
          pointerEventsStyle('none'),
        ]}
      />
    </>
  );
}

// RNW Pressable assigns tabIndex=0 even with focusable={false}. A button with
// tabIndex=-1 still takes focus on mousedown, which looks like a deliberate
// move outside the dialog to the focus restorer. Keep the press itself intact.
const backdropFocus = IS_WEB
  ? {
      tabIndex: -1 as const,
      onMouseDown: (event: React.MouseEvent) => {
        if (event.button === 0) event.preventDefault();
      },
    }
  : {};

/**
 * Full-bleed blur + dim that dismisses the surface when pressed.
 *
 * The dismiss target is a hit box that fills this component and sits BEHIND
 * `children`, never around them. It used to wrap them, which read fine on
 * native but is invalid on web: the hit box carries `accessibilityRole="button"`,
 * so react-native-web renders it as a real `<button>` — and every control inside
 * any Bloom surface (a dialog's own buttons, a menu's rows) became a nested
 * `<button>`. React reports that as a hydration error, and the nested control's
 * activation behaviour is undefined per the HTML spec.
 *
 * Hit testing is unchanged: the hit box still covers the whole area, `children`
 * render above it and take their own presses, and a press that lands on empty
 * space falls through to the hit box. Layout styles passed via `style` stay on
 * the outer box, so a caller that centres its panel with this component (the
 * centred dialog) keeps doing so.
 */
export const Backdrop = memo(function Backdrop({
  onPress,
  progress,
  disabled = false,
  blurIntensity = BACKDROP_BLUR_INTENSITY,
  blurTint = 'dark',
  dimColor = '#000',
  dimGradient,
  dimOpacity = BACKDROP_DIM_OPACITY,
  style,
  layerStyle,
  children,
  accessibilityLabel: accessibilityLabelProp,
  testID,
}: BackdropProps) {
  const rtl = useIsRtl();
  const common = useCommonMessages();
  const accessibilityLabel = accessibilityLabelProp ?? common.dismiss;
  const inert = disabled || !onPress;
  // `undefined` unless this backdrop is inside a declared separate native
  // window. On Android that is the difference between a real blur and a crash.
  const blurTarget = useWindowedBlurTarget();
  const reduced = useReducedTransparency();

  // The press target must stay a pure hit box. Two things a caller's `style`
  // can carry would break the visuals if honoured there:
  //   - `opacity`, because `backdrop-filter` samples nothing under an ancestor
  //     that composites in isolation, so the fade would erase the blur;
  //   - `backgroundColor`, which would paint an opaque sheet UNDER the blur —
  //     a second backdrop, and the reason menus and sheets rendered solid black
  //     while the image viewer (which passed no background) looked right.
  // Both are hoisted onto the layers, where they mean what the caller intended.
  const flat: ViewStyle = StyleSheet.flatten(style) ?? {};
  const { opacity: styleOpacity, backgroundColor: styleBackground, ...rootStyle } = flat;
  const staticOpacity = typeof styleOpacity === 'number' ? styleOpacity : 1;
  const resolvedDimColor = typeof styleBackground === 'string' ? styleBackground : dimColor;

  const layerProps: BackdropLayerProps = {
    blurTarget,
    reduced,
    blurIntensity: clampBackdropNumber(blurIntensity, BACKDROP_BLUR_INTENSITY, 100),
    blurTint,
    dimStyle: backdropDimStyle(resolvedDimColor, dimGradient, rtl),
    dimOpacity: clampBackdropNumber(dimOpacity, BACKDROP_DIM_OPACITY, 1),
    staticOpacity,
    layerStyle,
  };

  return (
    // `box-none` so this box never takes a press itself: the hit box below and
    // `children` above are what receive them.
    <View style={[[StyleSheet.absoluteFill, rootStyle], pointerEventsStyle('box-none')]}>
      <Pressable
        onPress={inert ? undefined : onPress}
        disabled={inert}
        // A dimming layer is not a focus stop on web: Escape and the panel's own
        // controls are the keyboard paths out. It stays labelled for screen
        // readers that surface it as the dismiss affordance.
        focusable={false}
        {...backdropFocus}
        accessibilityRole={inert ? undefined : 'button'}
        accessibilityLabel={inert ? undefined : accessibilityLabel}
        testID={testID}
        style={[StyleSheet.absoluteFill, pointerEventsStyle('auto')]}
      >
        {/* Split into two components rather than branching inside one, so the
            reanimated hooks stay unconditional AND a caller without a shared
            value gets layers reanimated never touches. Which branch a call site
            takes is fixed by whether it passes `progress` at all, so this never
            swaps mid-life. */}
        {progress ? (
          <AnimatedBackdropLayers progress={progress} {...layerProps} />
        ) : (
          <StaticBackdropLayers {...layerProps} />
        )}
      </Pressable>
      {children}
    </View>
  );
});

Backdrop.displayName = 'Backdrop';

const styles = StyleSheet.create({
  root: {
    // Web: the portal root is `fixed; inset: 0`, but a plain absolute child of
    // it anchors to the document flow in some browsers once the page scrolls —
    // pin this box to the viewport itself. Native: absolute fill inside the
    // Outlet, which is already full-screen.
    // `absoluteFillObject` was removed in RN 0.85 — the inset is written out.
    position: Platform.OS === 'web' ? WEB_POSITION_FIXED : 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
});
