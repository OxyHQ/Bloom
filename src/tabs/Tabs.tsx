import { ScrollEdgeMask } from '../layout/ScrollEdgeMask';
import { ScrollArea } from '../layout/ScrollArea';
import { ScrollEdgeFade, useHorizontalScrollEdges } from '../layout/ScrollEdgeFade';
import { webDataSet } from '../styles/web-data';
import type React from 'react';
import {
  type ComponentRef,
  createContext,
  forwardRef,
  memo,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  View,
  Pressable,
  type ScrollView,
  StyleSheet,
  type LayoutRectangle,
  type TextStyle,
  type KeyDownEvent,
} from 'react-native';
import { MotionWrapper } from '../motion/motion-host';
import {
  animateMotionValue,
  getMotionValue,
  setMotionValue,
  useDerivedMotionValue,
  useMotionStyle,
  useMotionValue,
} from '../motion/motion-value';
import { cubicBezierProgressAt } from '../motion/spec';
import { sampledTiming } from '../motion/timing';
import { MOTION } from '../motion/tokens';

import { useTheme } from '../theme/use-theme';
import { useScreenReselect } from '../screen/reselect';
import type { Theme } from '../theme/types';
import { Text } from '../typography';
import { TYPE_SCALE } from '../typography/scale';
import { useInteractionState } from '../hooks/use-interaction-state';
import { borderRadius, animation } from '../styles/tokens';
import { hairlineOn, surfaceFillOn, useSurfaceFill } from '../styles/surface-levels';
import { interactiveWebCss, useInteractiveWebCss } from '../styles/interactive-web-css';
import { handleRovingKeyDown, useRovingTabIndex } from '../hooks/roving-focus';
import { useNativeRovingGroup, type NativeRovingItemProps } from '../hooks/use-native-roving-group';
import { mergeRefs } from '../hooks/merge-refs';
import { usePlatformKeyboard } from '../platform-surface/context';
import type { WebCssStyle } from '../styles/web-view-style';
import type { TabsContentProps, TabsProps, TabsTriggerProps, TabsVariant } from './types';
import { IS_WEB } from '../styles/platform';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

/**
 * Tabs and its pill tab switcher.
 * Colours are Bloom's theme through the button recipe (`button/shared.ts`
 * ramps).
 *
 * `underline` — `Tab`:
 *   strip      gap 4, 1px separator baseline (neutral-200 / dark neutral-800)
 *   trigger    px 10, py 8, gap 10 (label group ↔ count)
 *   label      gap 6 with a 16px icon; selected body-medium accent-600,
 *              idle body-regular text-primary. The icon takes the label colour.
 *   count      radius 4, px 4, py 1, caption-1-medium.
 *              selected: accent-100 (dark accent-800 @60%) on accent-600.
 *              idle:     black/10 on text-primary, the whole badge at 50%.
 *   underline  3px, label-wide, rounded top corners, flush with the baseline.
 *
 * `pill` / `filled` — `PillTab` blue / gray:
 *   strip      gap 4, no chrome
 *   trigger    px 8, py 5, gap 4, 20px icon, body-medium label
 *   idle       label + icon neutral-500; a hover layer fades in over 200ms
 *              (blue: neutral-100 / dark neutral-800; gray: neutral-100 /
 *              dark neutral-700 @60%)
 *   selected   a thumb slides between pills over 300ms with a small overshoot
 *              (`cubic-bezier(0.34, 1.2, 0.64, 1)`).
 *              blue: accent-50 (dark accent-950 @60%), label + icon accent-500
 *              gray: neutral-200 (dark neutral-800), label + icon text-primary
 *
 * `outlined` is kept for existing call sites and renders as `pill`.
 *
 * Both pill variants are FULL pills (Bloom's rule for button-like controls);
 * the gray one is not given a smaller corner radius. No press scale; press
 * borrows the hover paint on native. Every slide and fade is skipped under
 * reduced motion.
 */

type TriggerLayout = Pick<LayoutRectangle, 'x' | 'width'>;

/**
 * Re-read ONE trigger's geometry from the platform and report it back.
 *
 * A callback rather than a return value because measuring is asynchronous on
 * both platforms: react-native-web defers to a `setTimeout(0)` inside
 * `UIManager.measure`, and native hops to the UI thread. Each trigger keeps its
 * own host ref and hands the strip this instead, so the registry says exactly
 * what it needs — a position on demand — and nothing about what a trigger
 * renders.
 */
type TriggerMeasure = (report: (layout: TriggerLayout) => void) => void;

// The leading edge arrives a fifth of a beat before the trailing edge.
// Sample once. CSS and the UI thread can play the same curves with no JS tick.
const UNDERLINE_HEIGHT = 3;
const GLIDE_MIN = 250;
const GLIDE_MAX = 400;
const EMPHASIZED = [0.2, 0, 0, 1] as const;
const LEAD = sampledTiming(GLIDE_MIN, (t) => cubicBezierProgressAt(EMPHASIZED, t / 0.8));
const TRAIL = sampledTiming(GLIDE_MIN, (t) => cubicBezierProgressAt(EMPHASIZED, (t - 0.2) / 0.8));

/** The pill thumb: 300ms with a spring-like settle. */
const PILL_TIMING = MOTION.thumb;

/** Visibility, not travel — the indicator fades, it does not slide, in and out. */
const HIGHLIGHT_FADE = MOTION.fade;

/** `transition-colors duration-150 ease` on a trigger's label. */
const COLOR_TRANSITION_MS = animation.duration.fast;

/** The pill hover layer, `transition-opacity duration-200 ease-out`. */
const HOVER_FADE_MS = 200;

type IndicatorPlacement = TriggerLayout & {
  value: string;
  until: number;
};

/**
 * Fraction of the distance to the neighbour a drag must cover before releasing
 * commits. Below it the underline springs home and nothing navigates.
 */
const COMMIT_THRESHOLD = 0.4;

/**
 * How far the underline may stray past the first/last tab, and how heavily that
 * travel is damped. A rubber-band is reserved for the edge, where "there is
 * nothing there" is the true message; used anywhere else it would promise a
 * neighbour that is about to arrive, which is the opposite of what happens.
 */
const EDGE_RUBBER_BAND_DAMPING = 0.25;
const EDGE_RUBBER_BAND_MAX = 32;

/** Above this the count renders as "99+", so a large tally cannot stretch a tab. */
const MAX_DISPLAYED_COUNT = 99;

function formatCount(count: number): string {
  return count > MAX_DISPLAYED_COUNT ? `${MAX_DISPLAYED_COUNT}+` : String(count);
}

/** `outlined` is a legacy alias and renders as the accent pill. */
type ResolvedVariant = 'underline' | 'pill' | 'filled';

function resolveVariant(variant: TabsVariant): ResolvedVariant {
  return variant;
}

export interface TabsPaint {
  /** The strip's 1px baseline (`underline`). */
  separator: string;
  /** The 2px underline. */
  underline: string;
  /** The sliding pill thumb. */
  thumb: string;
  /** The idle pill's hover layer. */
  hover: string;
  selectedLabel: string;
  selectedIcon: string;
  idleLabel: string;
  idleIcon: string;
  countSelectedBackground: string;
  countSelectedForeground: string;
  countIdleBackground: string;
  countIdleForeground: string;
  /** Keyboard focus ring (`border-focus-ring`, accent-500). */
  ring: string;
}

/**
 * Every colour a strip paints, per variant. Pure — takes the theme rather than
 * calling `useTheme()`, so it can be walked over presets and modes.
 */
export function resolveTabsPaint(
  theme: Theme,
  variant: TabsVariant,
  surface = theme.colors.background,
): TabsPaint {
  const c = theme.colors;
  const raised = surfaceFillOn(theme, surface);
  const hairline = hairlineOn(theme, surface);
  const count = {
    countSelectedBackground: c.primarySubtle,
    countSelectedForeground: c.primarySubtleForeground,
    countIdleBackground: c.backgroundTertiary,
    countIdleForeground: c.text,
    separator: hairline,
    underline: c.primary,
    ring: c.primary,
  };
  switch (resolveVariant(variant)) {
    case 'underline':
      return {
        ...count,
        thumb: 'transparent',
        hover: 'transparent',
        selectedLabel: c.primarySubtleForeground,
        selectedIcon: c.primarySubtleForeground,
        idleLabel: c.text,
        idleIcon: c.text,
      };
    case 'pill':
      return {
        ...count,
        thumb: c.primarySubtle,
        hover: surfaceFillOn(theme, raised),
        selectedLabel: c.primarySubtleForeground,
        selectedIcon: c.primarySubtleForeground,
        idleLabel: c.textSecondary,
        idleIcon: c.textSecondary,
      };
    case 'filled':
    default:
      return {
        ...count,
        thumb: raised,
        hover: surfaceFillOn(theme, raised),
        selectedLabel: c.text,
        selectedIcon: c.text,
        idleLabel: c.textSecondary,
        idleIcon: c.textSecondary,
      };
  }
}

/** Per-variant trigger geometry (`Tab` vs `PillTab`). */
const GEOMETRY = {
  underline: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 10,
    labelGap: 6,
    icon: 16,
    radius: 4,
  },
  pill: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 4,
    labelGap: 4,
    icon: 20,
    radius: borderRadius.full,
  },
  filled: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 4,
    labelGap: 4,
    icon: 20,
    radius: borderRadius.full,
  },
} as const;

/** The strip's gap between triggers (`gap-1`), both variants. */
const STRIP_GAP = 4;

// ---------------------------------------------------------------------------
//  Web: keyboard focus ring, colour transitions, disabled cursor
//
//  A trigger is a react-native-web `Pressable`, so no inline style can carry
//  `:focus-visible` or a transition keyed to a state change. The hook is a
//  `data-*` attribute through `dataSet` because react-native-web puts no class
//  of ours on the DOM. `base` puts the LAYOUT half of the
//  shared reset back, which is written for a raw `<button>`.
// ---------------------------------------------------------------------------

const STYLE_ID = 'bloom-tabs-web-css';
const TRIGGER = '[data-bloom-tabs-trigger]';
/** The strip — the owner a trigger's keyboard walks within. */
const STRIP = '[data-bloom-tabs-strip]';

function isSelectedTab(element: HTMLElement): boolean {
  return element.getAttribute('aria-selected') === 'true';
}

const BLOOM_TABS_CSS = interactiveWebCss({
  selector: TRIGGER,
  varPrefix: 'bloom-tabs',
  base: `
    display: flex;
    flex-direction: row;
    align-items: center;
    justify-content: center;
    box-sizing: border-box;
    position: relative;
    white-space: nowrap;
  `,
  transition: 'none',
  hover: { declarations: 'opacity: 1;' },
  outlineOffset: 0,
  extraRules: `${TRIGGER}:disabled,
${TRIGGER}[aria-disabled="true"] {
  cursor: not-allowed;
}
${TRIGGER} [data-bloom-tabs-label],
${TRIGGER} [data-bloom-tabs-icon] {
  transition: color ${COLOR_TRANSITION_MS}ms ease;
}
[data-bloom-tabs-hover] {
  transition: opacity ${HOVER_FADE_MS}ms ease-out;
}
@media (prefers-reduced-motion: reduce) {
${TRIGGER} [data-bloom-tabs-label],
${TRIGGER} [data-bloom-tabs-icon],
[data-bloom-tabs-hover] {
  transition: none;
}
}`,
});

interface TabsContextValue {
  /**
   * The selected value on the CONTROLLED path, `undefined` on the focus-driven
   * one. Which of the two is in play is the whole discriminator — see
   * {@link TabsProps.value} — and it decides who may write the underline's
   * shared values, so there is never more than one writer.
   */
  selectedValue: string | undefined;
  onValueChange: ((value: string) => void) | undefined;
  onReorder: TabsProps['onReorder'];
  draggedValue: React.MutableRefObject<string | null>;
  reorderableValues: React.MutableRefObject<Set<string>>;
  reorderNeighbor: (value: string, direction: -1 | 1) => void;
  variant: ResolvedVariant;
  paint: TabsPaint;
  fullWidth: boolean;
  /**
   * A trigger hands the strip a way to RE-READ its own geometry, and takes it
   * back on unmount. See `remeasureTriggers` for why the strip cannot simply
   * keep whatever `onLayout` last reported.
   */
  registerTrigger: (value: string, measure: TriggerMeasure) => () => void;
  /** A trigger reports the geometry its own `onLayout` just handed it. */
  reportTriggerLayout: (value: string, layout: TriggerLayout) => void;
  /** A trigger reports that the ROUTER considers it focused. */
  reportFocused: (value: string) => void;
  /**
   * A trigger joins the strip's native keyboard (`hooks/use-native-roving-group.ts`)
   * with whether it is disabled, and leaves it on unmount.
   */
  registerKeyboardTrigger: (value: string, disabled: boolean) => () => void;
  /** A trigger's keyboard props on a native host that gives Bloom the window's keys. */
  rovingItem: (value: string, disabled: boolean) => NativeRovingItemProps;
  /**
   * What an arrow key does on web: `follow` selects the tab it lands on
   * (automatic activation, the controlled path), `manual` only moves focus and
   * leaves Enter/Space to select (the focus-driven path, where selecting is a
   * navigation). See `TabsProps.value`.
   */
  activation: 'follow' | 'manual';
}

const TabsContext = createContext<TabsContextValue | null>(null);

/**
 * The imperative surface a horizontal drag gesture drives the underline through.
 *
 * It lives here rather than in the gesture's own code because every quantity the
 * drag needs — where the neighbouring trigger is, how wide it is, whether there
 * IS a neighbour — is measured layout the strip already holds and nothing
 * outside it can see. The gesture supplies one number, the finger's delta; the
 * strip decides what that means.
 *
 * Obtained via a `ref` on `Tabs`. The gesture belongs in the LAYOUT beside the
 * strip, never inside a tab screen — a gesture mounted in a screen is destroyed
 * by the navigation it commits, mid-release.
 */
export interface TabsDragController {
  /**
   * A touch landed. The strip fixes the neighbours the drag can travel toward
   * (the tabs either side of the selected one, on screen), so the underline
   * follows `dragTranslation` from here with no JS per frame.
   *
   * The underline travels OPPOSITE the finger, because that is where the
   * incoming tab is: dragging left reveals the NEXT tab, which sits to the
   * right. Travel is clamped at the neighbour — the underline stops exactly
   * where it would land, so it never promises more than the release delivers —
   * and at the first/last tab it rubber-bands instead.
   */
  begin(): void;
  /**
   * The touch ended with the finger `translationX` from where it landed.
   * Returns the tab releasing there commits, or `null` for "no commit": the
   * drag has not passed the threshold, or there is no neighbour that way.
   *
   * On a commit the travel is FOLDED into the underline's base position, so
   * the focus change that follows springs from where the finger let go. With
   * none, the underline springs home. Either way it takes the travel over from
   * `dragTranslation` and zeroes it for the next touch.
   */
  release(translationX: number): string | null;
}

/** Where a drag from the selected tab is: the underline's offset and width change, and how far to the neighbour. */
function dragTravel(
  translation: number,
  active: number,
  nextDistance: number,
  nextWidth: number,
  previousDistance: number,
  previousWidth: number,
): { offset: number; width: number; progress: number } {
  'worklet';
  if (active === 0) return { offset: 0, width: 0, progress: 0 };
  // Opposite the finger: dragging LEFT reveals the NEXT tab, which is to the
  // right, so that is where the underline goes.
  const travel = -translation;
  const toNext = travel > 0;
  const distance = toNext ? nextDistance : previousDistance;
  if (Number.isNaN(distance)) {
    // First or last tab. Resist, never commit — the rubber-band is the honest
    // signal that there is nothing in that direction.
    const damped = Math.min(Math.abs(travel) * EDGE_RUBBER_BAND_DAMPING, EDGE_RUBBER_BAND_MAX);
    return { offset: Math.sign(travel) * damped, width: 0, progress: 0 };
  }
  // Clamped at the neighbour: the underline stops exactly where releasing
  // would leave it, so it never promises travel the commit cannot deliver.
  const progress = Math.min(Math.abs(travel) / Math.abs(distance), 1);
  return {
    offset: distance * progress,
    width: (toNext ? nextWidth : previousWidth) * progress,
    progress,
  };
}

function travelOffset(t: number, a: number, nd: number, nw: number, pd: number, pw: number) {
  'worklet';
  return dragTravel(t, a, nd, nw, pd, pw).offset;
}

function travelWidth(t: number, a: number, nd: number, nw: number, pd: number, pw: number) {
  'worklet';
  return dragTravel(t, a, nd, nw, pd, pw).width;
}

function useTabsContext(component: string): TabsContextValue {
  const ctx = useContext(TabsContext);
  if (!ctx) {
    // A trigger has no geometry, underline or keyboard of its own: the strip
    // owns all three. Say what the panel-less strip is, since that is what a
    // caller reaching for a bare trigger usually wants.
    throw new Error(
      `${component} must be used within a Tabs. Tabs is the strip itself, and TabsContent is ` +
        'optional: for a strip that switches views elsewhere, render ' +
        '<Tabs value={…} onValueChange={…}> with TabsTrigger children and no TabsContent.',
    );
  }
  return ctx;
}

const TabsBarComponent = forwardRef<TabsDragController, TabsProps>(function TabsBar(
  {
    value,
    onValueChange: reportValue,
    pressOpenTab = 'report',
    onReorder,
    hasSelection = true,
    dragTranslation,
    variant = 'underline',
    fullWidth = false,
    fadeMode = 'overlay',
    label,
    children,
    style,
    testID,
  },
  dragRef,
) {
  const theme = useTheme();
  const reselect = useScreenReselect();
  const onValueChange = useMemo(
    () =>
      pressOpenTab === 'reselect' && reportValue
        ? (next: string) => (next === value ? reselect() : reportValue(next))
        : reportValue,
    [pressOpenTab, reportValue, value, reselect],
  );
  useInteractiveWebCss(STYLE_ID, BLOOM_TABS_CSS);
  const resolvedVariant = resolveVariant(variant);
  const isUnderline = resolvedVariant === 'underline';
  const surface = useSurfaceFill();
  const paint = useMemo(() => resolveTabsPaint(theme, variant, surface), [theme, variant, surface]);
  const reducedMotion = usePrefersReducedMotion();
  const slideTiming = isUnderline ? MOTION.slide : PILL_TIMING;

  // One shared underline that translates + resizes between triggers. Triggers
  // report their measured {x, width}; whoever owns the selection drives these
  // shared values IMPERATIVELY, and `useAnimatedStyle` below only ever READS
  // them. That split is what makes the animation work on web, where returning
  // an animation from inside a mapper silently does nothing.
  const indicatorX = useMotionValue(0);
  // Right edge for an underline, width for a pill.
  const indicatorExtent = useMotionValue(0);
  const clipRef = useRef<HTMLElement>(null);
  const fillRef = useRef<HTMLElement>(null);
  // The last destination that actually had geometry, even if the newly
  // selected tab is still waiting for its first layout.
  const placementRef = useRef<IndicatorPlacement | null>(null);
  // Starts hidden: a strip whose active trigger has not been measured yet must
  // not flash an underline at the origin on its first frame.
  const indicatorOpacity = useMotionValue(0);
  // A drag's travel, added to the settled position/width rather than replacing
  // them, so a release can fold it into the base without a visible jump: live
  // from the finger (`dragX`/`dragWidth`, derived from `dragTranslation` and
  // the neighbours `begin` fixed), then handed to `settleX`/`settleWidth` to
  // spring home.
  const ownTranslation = useMotionValue(0);
  const translation = dragTranslation ?? ownTranslation;
  const dragActive = useMotionValue(0);
  const nextDistance = useMotionValue(Number.NaN);
  const nextWidth = useMotionValue(0);
  const previousDistance = useMotionValue(Number.NaN);
  const previousWidth = useMotionValue(0);
  const travelInputs = [
    translation,
    dragActive,
    nextDistance,
    nextWidth,
    previousDistance,
    previousWidth,
  ] as const;
  const dragX = useDerivedMotionValue(travelInputs, travelOffset);
  const dragWidth = useDerivedMotionValue(travelInputs, travelWidth);
  const settleX = useMotionValue(0);
  const settleWidth = useMotionValue(0);
  const neighboursRef = useRef<{ next?: string; previous?: string }>({});

  const triggerLayoutsRef = useRef<Record<string, TriggerLayout>>({});
  // How to ask each trigger where it is NOW, keyed by value. Registration order
  // carries no meaning — everything that consumes the geometry orders itself by
  // measured `x`, which is the only ordering that survives a reorder.
  const triggerMeasuresRef = useRef(new Map<string, TriggerMeasure>());
  const remeasureScheduledRef = useRef(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const edges = useHorizontalScrollEdges();
  const { offsetForCenter, webRtl } = edges;
  const stripRef = useRef<ComponentRef<typeof View>>(null);
  // The value the underline currently belongs to, from EITHER path. A ref
  // because the layout callback below must see the latest selection without
  // being re-created — and therefore re-firing — on every selection change.
  const selectedValueRef = useRef<string | undefined>(value);

  // Mirroring moves every trigger without necessarily resizing one. Discard
  // the old physical positions before either selection path can scroll to one.
  // The normal measurement pass below places the indicator on the new row.
  const measuredRtl = useRef(webRtl);
  useLayoutEffect(() => {
    if (measuredRtl.current === webRtl) return;
    measuredRtl.current = webRtl;
    triggerLayoutsRef.current = {};
    remeasureScheduledRef.current = false;
    placementRef.current = null;
  }, [webRtl]);

  const moveIndicator = useCallback(
    (tabValue: string, target: TriggerLayout) => {
      const previous = placementRef.current;
      const now = Date.now();
      const selecting = previous !== null && previous.value !== tabValue;
      const moving = previous !== null && now < previous.until;
      const animate = !reducedMotion && (selecting || moving);
      // A changed label weight can move the destination back a pixel. An
      // interruption can also arrive before we reach the previous selection.
      // The leading edge must follow the *painted* position in either case.
      const center = target.x + target.width / 2;
      let origin = previous ? previous.x + previous.width / 2 : center;
      if (moving && isUnderline && animate) {
        if (IS_WEB) {
          const clip = clipRef.current?.getBoundingClientRect?.();
          const fill = fillRef.current?.getBoundingClientRect?.();
          if (clip && fill && clip.width > 0) origin = (fill.left - clip.left + clip.width) / 2;
        } else {
          origin = (getMotionValue(indicatorX) + getMotionValue(indicatorExtent)) / 2;
        }
      }
      const distance = center - origin;
      // Keep a correction inside the original selection's settle window.
      const correcting = moving && !selecting;
      const duration = isUnderline
        ? correcting
          ? previous.until - now
          : Math.min(GLIDE_MAX, GLIDE_MIN + Math.abs(distance) / 10)
        : PILL_TIMING.duration;
      placementRef.current = { ...target, value: tabValue, until: animate ? now + duration : 0 };
      const extent = isUnderline ? target.x + target.width : target.width;
      if (isUnderline) {
        if (animate) {
          const left = distance > 0 ? TRAIL : LEAD;
          const right = distance < 0 ? TRAIL : LEAD;
          // Reanimated reuses the old start time for an unchanged endpoint.
          // Giving that edge the shorter remaining duration would skip ahead.
          if (!correcting || previous.x !== target.x) {
            animateMotionValue(indicatorX, target.x, { ...left, duration });
          }
          if (!correcting || previous.x + previous.width !== extent) {
            animateMotionValue(indicatorExtent, extent, { ...right, duration });
          }
        } else {
          setMotionValue(indicatorX, target.x);
          setMotionValue(indicatorExtent, extent);
        }
      } else {
        animateMotionValue(indicatorX, target.x, PILL_TIMING, !animate);
        animateMotionValue(indicatorExtent, extent, PILL_TIMING, !animate);
      }
      // Reveal only while something IS selected. Geometry keeps arriving while
      // a non-tab sibling route is showing — the measurement pass below is
      // precisely what makes it arrive — and fading the underline back in there
      // would re-assert a tab the reader has left. Read from the closure rather
      // than a ref: a ref written in an effect is still stale at this point,
      // because a child's effect runs before its parent's.
      if (hasSelection) animateMotionValue(indicatorOpacity, 1, HIGHLIGHT_FADE, reducedMotion);
      return animate;
    },
    [indicatorX, indicatorExtent, indicatorOpacity, hasSelection, reducedMotion, isUnderline],
  );

  // Keep the active tab in view when the strip overflows its viewport. Centring
  // is what makes a ROUTED strip usable: arriving at a tab that is scrolled out
  // of sight — via a deep link, a Back, or simply a long tab set — must not
  // look like an empty selection.
  const revealTrigger = useCallback(
    (target: TriggerLayout, animate: boolean) => {
      if (fullWidth) return;
      const x = offsetForCenter(target.x + target.width / 2);
      if (x !== undefined) scrollRef.current?.scrollTo({ x, animated: animate && !reducedMotion });
    },
    [fullWidth, offsetForCenter, reducedMotion],
  );

  const revealMeasuredSelection = () => {
    const selected = selectedValueRef.current;
    const target = selected === undefined ? undefined : triggerLayoutsRef.current[selected];
    if (hasSelection && target)
      revealTrigger(target, Date.now() < (placementRef.current?.until ?? 0));
  };

  const applySelection = useCallback(
    (tabValue: string) => {
      const target = triggerLayoutsRef.current[tabValue];
      // Not measured yet — `reportTriggerLayout` places it on arrival.
      if (!target) return;
      const animate = moveIndicator(tabValue, target);
      revealTrigger(target, animate);
    },
    [moveIndicator, revealTrigger],
  );

  /**
   * Record where a trigger is, from whichever source measured it, and keep the
   * underline glued to it.
   *
   * Ordinary reflow snaps in place. A measurement can also finish a pending
   * selection or adjust one still in flight.
   */
  const applyTriggerLayout = useCallback(
    (tabValue: string, layout: TriggerLayout) => {
      // A measurement requested before the switch can finish afterwards.
      // A hidden strip can report zero through onLayout as well as measure.
      if (measuredRtl.current !== webRtl || layout.width <= 0) return;
      const previous = triggerLayoutsRef.current[tabValue];
      // Unchanged geometry must be a no-op, not a re-place: a measurement pass
      // runs after every render, and re-placing would cancel a selection slide
      // mid-flight for no reason.
      if (previous !== undefined && previous.x === layout.x && previous.width === layout.width) {
        return;
      }
      triggerLayoutsRef.current[tabValue] = layout;
      if (tabValue !== selectedValueRef.current) return;
      applySelection(tabValue);
    },
    [applySelection, webRtl],
  );

  /**
   * Re-read EVERY trigger's position from the platform.
   *
   * This exists because `onLayout` cannot be trusted to report a MOVE. On
   * react-native-web it is backed by a single `ResizeObserver`
   * (`modules/useElementLayout`), which fires for a SIZE change and never for a
   * position-only one — so a trigger inserted, removed or reordered after first
   * layout shifts every trigger after it while not one of them re-reports, and
   * the underline stays where the stale numbers put it: silently, one tab off,
   * only on the first paint after an async tab list lands. A tab whose own
   * width changes has the same effect on its neighbours.
   *
   * So `onLayout` is demoted to a change SIGNAL and the geometry is read back
   * explicitly, through the `measure` both platforms put on a host view ref. It
   * answers in the view's PARENT coordinate space, which is the space the
   * underline is positioned in and the same one `onLayout` reports — the two
   * sources cannot disagree about what they mean.
   */
  const remeasureTriggers = useCallback(() => {
    for (const [tabValue, measure] of triggerMeasuresRef.current) {
      measure((layout) => {
        // Ignore late responses from a removed or replaced trigger.
        if (triggerMeasuresRef.current.get(tabValue) !== measure) return;
        applyTriggerLayout(tabValue, layout);
      });
    }
  }, [applyTriggerLayout]);

  const scheduleRemeasure = useCallback(() => {
    // One pass per turn, however many signals arrive: a mount registers N
    // triggers and reports N layouts, which is N+1 reasons to measure the same
    // frame. A microtask, so the pass is queued before the browser paints the
    // frame the change landed in.
    if (remeasureScheduledRef.current) return;
    remeasureScheduledRef.current = true;
    queueMicrotask(() => {
      remeasureScheduledRef.current = false;
      remeasureTriggers();
    });
  }, [remeasureTriggers]);

  const registerTrigger = useCallback((tabValue: string, measure: TriggerMeasure) => {
    triggerMeasuresRef.current.set(tabValue, measure);
    return () => {
      triggerMeasuresRef.current.delete(tabValue);
      // A tab that is gone must not keep a position in the geometry the drag
      // controller orders itself by, or a swipe can commit to a trigger that is
      // no longer on screen.
      delete triggerLayoutsRef.current[tabValue];
    };
  }, []);

  const reportTriggerLayout = useCallback(
    (tabValue: string, layout: TriggerLayout) => {
      // Snap onto the active trigger the moment it is first measured (mount), or
      // when its size changes — never slide in from the origin.
      applyTriggerLayout(tabValue, layout);
      // One trigger changing size moves every trigger after it, and not one of
      // them will say so.
      scheduleRemeasure();
    },
    [applyTriggerLayout, scheduleRemeasure],
  );

  // Native keyboard (a host giving Bloom the window's keys, as OxyOS's): the
  // strip is ONE Tab stop, the selected tab, and ← → Home End move between the
  // tabs, as the web's do (`hooks/roving-focus.ts` below) and as a Mac's tab
  // view and segmented control are one key view. On the controlled path an
  // arrow selects the tab it reaches (automatic activation) and the keyboard
  // moves once the value lands, so the tab is said once, already selected; on
  // the focus-driven path selecting is navigating, so the arrows move the
  // keyboard alone and Space or Return opens the tab (manual activation). The
  // tabs in the order they are laid out, left to right, so → is always the
  // one to the right.
  const platformKeyboard = usePlatformKeyboard();
  const nativeKeys = !IS_WEB && platformKeyboard !== null;
  const keyboardTriggersRef = useRef(new Map<string, boolean>());
  // The router's tab, on the focus-driven path: the one the keyboard rests on.
  const [routedValue, setRoutedValue] = useState<string | undefined>(undefined);
  // A tab joining or leaving can change which one is the strip's stop.
  const [, setKeyboardTriggerCount] = useState(0);
  const registerKeyboardTrigger = useCallback(
    (tabValue: string, disabled: boolean) => {
      keyboardTriggersRef.current.set(tabValue, disabled);
      if (nativeKeys) setKeyboardTriggerCount((count) => count + 1);
      return () => {
        keyboardTriggersRef.current.delete(tabValue);
        if (nativeKeys) setKeyboardTriggerCount((count) => count + 1);
      };
    },
    [nativeKeys],
  );
  const roving = useNativeRovingGroup<string>({
    items: () =>
      [...keyboardTriggersRef.current]
        .map(([tabValue, disabled]) => ({ value: tabValue, disabled }))
        .sort(
          (a, b) =>
            (triggerLayoutsRef.current[a.value]?.x ?? 0) -
            (triggerLayoutsRef.current[b.value]?.x ?? 0),
        ),
    value: value ?? routedValue,
    select: (next) => onValueChange?.(next),
    orientation: 'horizontal',
    homeEnd: true,
    wrap: true,
    activation: value === undefined ? 'manual' : 'follow',
  });
  const rovingItem = roving.itemProps;

  const reportFocused = useCallback(
    (tabValue: string) => {
      selectedValueRef.current = tabValue;
      setRoutedValue(tabValue);
      applySelection(tabValue);
    },
    [applySelection],
  );

  // CONTROLLED path only: the bar owns the underline when `value` is provided.
  // Syncing an imperative animation to a controlled prop is a legitimate effect
  // (external-system sync). On the focus-driven path each trigger reports
  // instead, so this stays out of the way and there is only ever one writer.
  useEffect(() => {
    if (value === undefined) return;
    selectedValueRef.current = value;
    applySelection(value);
  }, [value, applySelection]);

  // Nothing is focused — fade out where it stands. Position is deliberately
  // untouched: see `TabsProps.hasSelection`. Placing this AFTER the controlled
  // effect leaves the last placement available when a tab regains focus.
  useEffect(() => {
    if (hasSelection) return;
    animateMotionValue(indicatorOpacity, 0, HIGHLIGHT_FADE, reducedMotion);
  }, [hasSelection, indicatorOpacity, reducedMotion]);

  // Every render of the strip is a render in which its contents may have MOVED:
  // a trigger inserted, removed or reordered, or one re-rendered at a new size.
  // Unconditional on purpose, rather than keyed on a signature of `children` —
  // any such signature has to be built from React keys or child props, both of
  // which the caller controls and neither of which is obliged to change on a
  // reorder. A pass writes nothing when nothing moved, so being wrong in this
  // direction costs a handful of reads and being wrong in the other direction
  // is the bug.
  useEffect(scheduleRemeasure);

  // Web: ONE tab stop for the strip — the selected tab, or the first enabled one
  // when none is — as the ARIA tabs pattern requires (`hooks/roving-focus.ts`).
  // The strip is whichever node carries `role="tablist"`: the scroll view's own
  // node, or the full-width row.
  useRovingTabIndex(
    () =>
      fullWidth
        ? (stripRef.current as unknown as Element | null)
        : ((
            scrollRef.current as unknown as { getScrollableNode?: () => Element | null } | null
          )?.getScrollableNode?.() ?? null),
    TRIGGER,
    isSelectedTab,
    STRIP,
  );

  useImperativeHandle(
    dragRef,
    (): TabsDragController => ({
      begin() {
        const current = selectedValueRef.current;
        // Ordered by measured position, so "the neighbour" means the tab next
        // to it ON SCREEN. Deriving it from child order instead would be wrong
        // the moment a caller reorders or conditionally renders a trigger.
        const ordered = Object.entries(triggerLayoutsRef.current).sort((a, b) => a[1].x - b[1].x);
        const index = ordered.findIndex(([tabValue]) => tabValue === current);
        const from = ordered[index]?.[1];
        const next = from ? ordered[index + 1] : undefined;
        const previous = from ? ordered[index - 1] : undefined;
        neighboursRef.current = { next: next?.[0], previous: previous?.[0] };
        setMotionValue(nextDistance, from && next ? next[1].x - from.x : Number.NaN);
        setMotionValue(nextWidth, from && next ? next[1].width - from.width : 0);
        setMotionValue(previousDistance, from && previous ? previous[1].x - from.x : Number.NaN);
        setMotionValue(previousWidth, from && previous ? previous[1].width - from.width : 0);
        setMotionValue(dragActive, from ? 1 : 0);
      },
      release(translationX) {
        const travel = dragTravel(
          translationX,
          getMotionValue(dragActive),
          getMotionValue(nextDistance),
          getMotionValue(nextWidth),
          getMotionValue(previousDistance),
          getMotionValue(previousWidth),
        );
        const toward =
          -translationX > 0 ? neighboursRef.current.next : neighboursRef.current.previous;
        const committed =
          toward !== undefined && travel.progress >= COMMIT_THRESHOLD ? toward : null;
        setMotionValue(dragActive, 0);
        setMotionValue(translation, 0);
        if (committed === null) {
          setMotionValue(settleX, getMotionValue(settleX) + travel.offset);
          setMotionValue(settleWidth, getMotionValue(settleWidth) + travel.width);
          animateMotionValue(settleX, 0, slideTiming, reducedMotion);
          animateMotionValue(settleWidth, 0, slideTiming, reducedMotion);
          return null;
        }
        // Fold, do not zero — see `TabsDragController.release`.
        setMotionValue(indicatorX, getMotionValue(indicatorX) + travel.offset);
        setMotionValue(
          indicatorExtent,
          getMotionValue(indicatorExtent) + travel.width + (isUnderline ? travel.offset : 0),
        );
        return committed;
      },
    }),
    [
      dragActive,
      indicatorX,
      indicatorExtent,
      isUnderline,
      nextDistance,
      nextWidth,
      previousDistance,
      previousWidth,
      reducedMotion,
      settleX,
      settleWidth,
      slideTiming,
      translation,
    ],
  );

  const draggedValue = useRef<string | null>(null);
  const reorderableValues = useRef(new Set<string>());
  const reorderNeighbor = useCallback(
    (from: string, direction: -1 | 1) => {
      const values = [...triggerMeasuresRef.current.keys()]
        .filter((item) => reorderableValues.current.has(item))
        .sort(
          (a, b) => (triggerLayoutsRef.current[a]?.x ?? 0) - (triggerLayoutsRef.current[b]?.x ?? 0),
        );
      const target = values[values.indexOf(from) + direction];
      if (target) onReorder?.(from, target);
    },
    [onReorder],
  );

  const contextValue = useMemo(
    (): TabsContextValue => ({
      selectedValue: value,
      onValueChange,
      onReorder,
      draggedValue,
      reorderableValues,
      reorderNeighbor,
      variant: resolvedVariant,
      paint,
      fullWidth,
      registerTrigger,
      reportTriggerLayout,
      reportFocused,
      registerKeyboardTrigger,
      rovingItem,
      activation: value === undefined ? 'manual' : 'follow',
    }),
    [
      value,
      onValueChange,
      onReorder,
      reorderNeighbor,
      resolvedVariant,
      paint,
      fullWidth,
      registerTrigger,
      reportTriggerLayout,
      reportFocused,
      registerKeyboardTrigger,
      rovingItem,
    ],
  );

  const containerStyle = useMemo(
    (): WebCssStyle => ({
      flexDirection: 'row',
      alignItems: 'center',
      // Start-aligned, never centred: a centred row that overflows its viewport
      // pushes the first tab into negative space, where it cannot be scrolled to.
      justifyContent: 'flex-start',
      gap: STRIP_GAP,
      // The strip is `w-full`: the baseline runs the container's whole
      // width even when the triggers do not fill it. As a scroll view's content
      // this is a floor, so an overflowing strip still scrolls.
      flexGrow: 1,
      // `border-b border-separator-border` — underline only; the pill
      // strips carry no chrome of their own.
      ...(isUnderline ? { borderBottomWidth: 1, borderBottomColor: paint.separator } : null),
    }),
    [isUnderline, paint.separator],
  );

  // `role="tablist"` and its name, on both platforms: a tab is said with its
  // place among the list's tabs ("2 of 3"), as VoiceOver and TalkBack say a
  // tab's. Natively the strip is no element of its own (`accessible` stays
  // false), so its tabs are still each one: iOS maps the role to no trait.
  const stripA11y: Record<string, unknown> = IS_WEB
    ? { role: 'tablist', 'aria-label': label, dataSet: { bloomTabsStrip: '' } }
    : { role: 'tablist', accessibilityLabel: label };

  // The underline sits OVER the baseline: it is `bottom-0` of a wrapper whose
  // child carries the border. An absolute child is placed inside the border,
  // so it is pulled down by the baseline's own width — read from the caller's
  // `style` too, so a strip that zeroes the border (a published consumer
  // does) does not get an underline hanging 1px below the strip.
  const baselineWidth = isUnderline ? (StyleSheet.flatten(style)?.borderBottomWidth ?? 1) : 0;

  // Keep both edges in the strip's coordinate space. The outer clip ends at
  // the right edge. Its translated fill starts at the left edge. Each receives
  // its own timing even when two labels have exactly the same width.
  const travelX = [indicatorX, settleX, dragX];
  const indicatorMotion = useMotionStyle({
    width: isUnderline
      ? [indicatorExtent, settleX, dragX, settleWidth, dragWidth]
      : [indicatorExtent, settleWidth, dragWidth],
    opacity: indicatorOpacity,
    translateX: isUnderline ? undefined : travelX,
  });
  const startMotion = useMotionStyle(isUnderline ? { translateX: travelX } : {});
  const clipNode = useMemo(() => mergeRefs([indicatorMotion.ref, clipRef]), [indicatorMotion.ref]);
  const fillNode = useMemo(() => mergeRefs([startMotion.ref, fillRef]), [startMotion.ref]);

  const indicator = (
    <MotionWrapper
      ref={IS_WEB ? clipNode : indicatorMotion.ref}
      pointerEvents="none"
      testID={testID ? `${testID}-indicator` : undefined}
      style={[
        isUnderline
          ? {
              position: 'absolute',
              left: 0,
              bottom: -baselineWidth,
              height: UNDERLINE_HEIGHT,
              overflow: 'hidden',
              borderTopRightRadius: UNDERLINE_HEIGHT,
            }
          : {
              position: 'absolute',
              left: 0,
              top: 0,
              bottom: 0,
              borderRadius: borderRadius.full,
              backgroundColor: paint.thumb,
            },
        indicatorMotion.style,
      ]}
    >
      {isUnderline ? (
        <MotionWrapper
          ref={IS_WEB ? fillNode : startMotion.ref}
          testID={testID ? `${testID}-indicator-start` : undefined}
          style={[
            {
              flex: 1,
              borderTopLeftRadius: UNDERLINE_HEIGHT,
              backgroundColor: paint.underline,
            },
            startMotion.style,
          ]}
        />
      ) : null}
    </MotionWrapper>
  );

  const EdgeHost = fadeMode === 'mask' ? ScrollEdgeMask : View;
  return (
    <TabsContext.Provider value={contextValue}>
      {fullWidth ? (
        // Kept, never flattened: the tab list holds its tabs for an assistive technology.
        <View
          ref={stripRef}
          {...stripA11y}
          collapsable={false}
          style={[containerStyle, style]}
          testID={testID}
        >
          {isUnderline ? null : indicator}
          {children}
          {isUnderline ? indicator : null}
        </View>
      ) : (
        // The host carries the edge fades: a strip wider than its viewport shows
        // where more tabs hide, so a clipped trigger reads as "scroll", not "cut off".
        <EdgeHost
          style={{ position: 'relative', flexShrink: 0, maxWidth: '100%' }}
          {...(fadeMode === 'mask'
            ? {
                start: webRtl ? edges.canScrollEnd : edges.canScrollStart,
                end: webRtl ? edges.canScrollStart : edges.canScrollEnd,
              }
            : {})}
        >
          <ScrollArea
            ref={scrollRef}
            {...stripA11y}
            horizontal
            // A tab strip owns its intrinsic cross-axis height. RN ScrollView's
            // default flexGrow: 1 otherwise consumes the list's remaining space.
            style={{ flexGrow: 0, flexShrink: 0 }}
            scrollbar="never"
            contentContainerStyle={[containerStyle, style]}
            onScroll={edges.onScroll}
            onContentSizeChange={(width, height) => {
              edges.onContentSizeChange(width, height);
              // In RTL the content width establishes the scroll origin. It may
              // arrive after both the viewport and the selected tab's layout.
              if (webRtl) revealMeasuredSelection();
            }}
            scrollEventThrottle={16}
            onLayout={(e) => {
              edges.onLayout(e);
              // Child geometry may arrive first, and a viewport resize need not
              // change any trigger's layout. Reveal the current selection in both
              // cases without depending on another child measurement or render.
              revealMeasuredSelection();
            }}
            testID={testID}
          >
            {isUnderline ? null : indicator}
            {children}
            {isUnderline ? indicator : null}
          </ScrollArea>
          {fadeMode === 'overlay' && edges.canScrollStart ? (
            <ScrollEdgeFade
              edge="start"
              webRtl={webRtl}
              testID={testID ? `${testID}-fade-start` : undefined}
            />
          ) : null}
          {fadeMode === 'overlay' && edges.canScrollEnd ? (
            <ScrollEdgeFade
              edge="end"
              webRtl={webRtl}
              testID={testID ? `${testID}-fade-end` : undefined}
            />
          ) : null}
        </EdgeHost>
      )}
    </TabsContext.Provider>
  );
});

const TabComponent: React.FC<TabsTriggerProps> = ({
  value,
  label,
  iconOnly = false,
  leading,
  leadingIcon: LeadingIcon,
  count,
  isFocused,
  disabled = false,
  reorderable = false,
  onPress: onPressProp,
  onLongPress,
  trailing,
  style,
  textStyle,
  testID,
}) => {
  const {
    selectedValue,
    onValueChange,
    onReorder,
    draggedValue,
    reorderableValues,
    reorderNeighbor,
    variant,
    paint,
    fullWidth,
    registerTrigger,
    reportTriggerLayout,
    reportFocused,
    registerKeyboardTrigger,
    rovingItem,
    activation,
  } = useTabsContext('TabsTrigger');
  // The two paths meet here: an explicit `isFocused` (router adapter) wins;
  // otherwise selection comes from the bar's controlled `value`.
  const isSelected = isFocused ?? value === selectedValue;
  const { state: hovered, onIn: onHoverIn, onOut: onHoverOut } = useInteractionState();
  // Native has no hover, so a held press borrows the hover paint — the only
  // other state defined. No press scale.
  const { state: pressed, onIn: onPressIn, onOut: onPressOut } = useInteractionState();
  const resolvedCount = count ?? 0;
  const showCount = resolvedCount > 0;
  const geometry = GEOMETRY[variant];
  const isUnderline = variant === 'underline';

  // The trigger's own host view. It stays here rather than in the strip because
  // the strip has no way to reach a child it did not create — it receives them
  // as `children` — and because a trigger is the only thing that knows its own
  // value, which is what the geometry has to be keyed by.
  const nodeRef = useRef<ComponentRef<typeof View> | null>(null);
  const pressRef = useRef<ComponentRef<typeof View> | null>(null);
  useEffect(() => {
    if (disabled || !reorderable) return;
    const values = reorderableValues.current;
    values.add(value);
    return () => {
      values.delete(value);
    };
  }, [disabled, reorderable, reorderableValues, value]);

  useEffect(() => {
    if (!IS_WEB || disabled || !reorderable || !onReorder) return;
    const element = pressRef.current as unknown as HTMLElement | null;
    if (!element?.addEventListener) return;
    const start = (event: DragEvent) => {
      draggedValue.current = value;
      event.dataTransfer?.setData('text/plain', value);
      if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    };
    const end = () => {
      draggedValue.current = null;
    };
    const over = (event: DragEvent) => {
      if (draggedValue.current && draggedValue.current !== value) event.preventDefault();
    };
    const drop = (event: DragEvent) => {
      const source = draggedValue.current;
      end();
      if (!source || source === value) return;
      event.preventDefault();
      onReorder(source, value);
    };
    element.draggable = true;
    element.addEventListener('dragstart', start);
    element.addEventListener('dragend', end);
    element.addEventListener('dragover', over);
    element.addEventListener('drop', drop);
    return () => {
      if (draggedValue.current === value) end();
      element.draggable = false;
      element.removeEventListener('dragstart', start);
      element.removeEventListener('dragend', end);
      element.removeEventListener('dragover', over);
      element.removeEventListener('drop', drop);
    };
  }, [disabled, reorderable, onReorder, draggedValue, value]);
  // Measure the fill in the same coordinates for mount, resize, and reorder.
  // Keep the whole trigger pressable. A pill covers it, an underline excludes
  // the horizontal padding but includes icons and counters.
  const padding = isUnderline && style ? StyleSheet.flatten(style) : undefined;
  const left = padding?.paddingLeft;
  const right = padding?.paddingRight;
  const startInset = isUnderline
    ? typeof left === 'number'
      ? left
      : geometry.paddingHorizontal
    : 0;
  const endInset = isUnderline
    ? typeof right === 'number'
      ? right
      : geometry.paddingHorizontal
    : 0;
  const indicatorLayout = useCallback(
    (x: number, width: number) =>
      width > startInset + endInset
        ? { x: x + startInset, width: width - startInset - endInset }
        : { x, width },
    [startInset, endInset],
  );
  const measureSelf = useCallback<TriggerMeasure>(
    (report) => {
      nodeRef.current?.measure((x, _y, width) => {
        report(indicatorLayout(x, width));
      });
    },
    [indicatorLayout],
  );

  // Registration IS the insertion/removal signal the strip acts on, so it must
  // outlive nothing: the cleanup drops both the measure hook and the geometry.
  useEffect(() => registerTrigger(value, measureSelf), [registerTrigger, value, measureSelf]);
  useEffect(
    () => registerKeyboardTrigger(value, disabled),
    [registerKeyboardTrigger, value, disabled],
  );
  const roving = rovingItem(value, disabled);

  // FOCUS-DRIVEN path only. This covers programmatic navigation too — a deep
  // link, a browser Back, a back gesture — because nothing here asks HOW the
  // change happened: the trigger simply re-renders focused and the underline
  // follows. On the controlled path the bar drives the underline instead, so
  // this stays out of the way to avoid two writers on one shared value.
  useEffect(() => {
    if (isFocused !== true) return;
    reportFocused(value);
  }, [isFocused, value, reportFocused]);

  const handlePress = useCallback(() => {
    if (disabled) return;
    onPressProp?.();
    // On the focus-driven path navigation is the caller's job (the router
    // adapter's trigger performs it), so reporting a selection here as well
    // would fight the router for the same underline.
    if (isFocused === undefined) onValueChange?.(value);
  }, [value, disabled, onValueChange, onPressProp, isFocused]);

  // Web keyboard (ARIA tabs): Left/Right move between tabs with wrap-around,
  // Home/End jump to the ends, disabled tabs are skipped, and Space selects —
  // react-native-web presses a `tab` on Enter only. Enter stays with its own
  // press handling.
  const webKeyboard = useMemo(
    () =>
      IS_WEB
        ? {
            // `nativeEvent.key` under React Native 0.88's `KeyDownEvent`; on
            // web `nativeEvent` is the browser's KeyboardEvent.
            onKeyDown: (event: KeyDownEvent) => {
              const key = event.nativeEvent as KeyboardEvent;
              if (
                reorderable &&
                !disabled &&
                onReorder &&
                key.ctrlKey &&
                key.shiftKey &&
                (key.key === 'ArrowLeft' || key.key === 'ArrowRight')
              ) {
                event.preventDefault();
                reorderNeighbor(value, key.key === 'ArrowLeft' ? -1 : 1);
                return;
              }
              handleRovingKeyDown(
                {
                  key: event.nativeEvent.key,
                  currentTarget: event.currentTarget,
                  preventDefault: () => event.preventDefault(),
                },
                {
                  selector: TRIGGER,
                  owner: STRIP,
                  orientation: 'horizontal',
                  homeEnd: true,
                  activate: activation,
                },
              );
            },
          }
        : {},
    [activation, reorderable, disabled, onReorder, reorderNeighbor, value],
  );

  const labelColor = isSelected ? paint.selectedLabel : paint.idleLabel;
  const iconColor = isSelected ? paint.selectedIcon : paint.idleIcon;

  const triggerStyle = useMemo(
    (): WebCssStyle => ({
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      paddingLeft: geometry.paddingHorizontal,
      paddingRight: geometry.paddingHorizontal,
      paddingTop: geometry.paddingVertical,
      paddingBottom: geometry.paddingVertical,
      gap: geometry.gap,
      borderRadius: geometry.radius,
      // `ring-2`, no offset — read by the adopted sheet's `:focus-visible` rule.
      '--bloom-tabs-ring': paint.ring,
    }),
    [geometry, paint.ring],
  );

  const labelTextStyle = useMemo(
    (): TextStyle => ({
      // Selected underline tabs go medium, idle ones regular; pill labels are
      // medium in both states.
      ...TYPE_SCALE[isUnderline && !isSelected ? 'body-regular' : 'body-medium'],
      color: labelColor,
    }),
    [isUnderline, isSelected, labelColor],
  );

  const renderedIcon = LeadingIcon ? (
    <View {...webDataSet({ bloomTabsIcon: '' })} style={{ flexShrink: 0 }}>
      <LeadingIcon width={geometry.icon} height={geometry.icon} fill={iconColor} />
    </View>
  ) : (
    (leading ?? null)
  );

  const showHoverLayer = !isUnderline && !isSelected && !disabled;
  const hasTrailing = trailing != null;

  const hoverLayer = showHoverLayer ? (
    <View
      pointerEvents="none"
      {...webDataSet({ bloomTabsHover: '' })}
      style={{
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        borderRadius: geometry.radius,
        backgroundColor: paint.hover,
        opacity: hovered || pressed ? 1 : 0,
      }}
    />
  ) : null;

  // With a `trailing` node the measured wrapper becomes the tab's row: the
  // press target, then the trailing node as its SIBLING. The wrapper is what
  // the strip measures, so the underline and the pill thumb span both, and the
  // hover layer moves up to it so the pill it paints does too. The press
  // target gives up its right padding to the gap before the trailing node,
  // which carries that padding instead.
  const tab = (
    <Pressable
      {...roving}
      ref={roving.ref ? mergeRefs([pressRef, roving.ref]) : pressRef}
      testID={testID}
      {...webDataSet({ bloomTabsTrigger: variant })}
      {...webKeyboard}
      style={[
        triggerStyle,
        hasTrailing && { paddingRight: geometry.labelGap },
        fullWidth && { flex: 1 },
        disabled && { opacity: 0.5 },
        style,
      ]}
      onPress={handlePress}
      onLongPress={disabled ? undefined : onLongPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      onHoverIn={onHoverIn}
      onHoverOut={onHoverOut}
      disabled={disabled}
      accessibilityRole="tab"
      accessibilityLabel={showCount ? `${label}, ${resolvedCount}` : label}
      // `aria-selected`, and NOT a web-only spelling of `accessibilityState`.
      // react-native-web's `createDOMProps` reads `aria-selected` (or the
      // deprecated `accessibilitySelected`) and does not look at
      // `accessibilityState` at all, so a strip that set only the latter
      // announced no selection on web at all — every tab equally current.
      // React Native's own `Pressable` folds `aria-selected` back into
      // `accessibilityState.selected`, so this one prop serves both platforms
      // and there is no second place for the answer to disagree. `disabled`
      // needs no counterpart: both Pressables already derive that state from
      // the `disabled` prop above.
      aria-selected={isSelected}
    >
      {hasTrailing ? null : hoverLayer}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: geometry.labelGap }}>
        {renderedIcon}
        {iconOnly && renderedIcon ? null : (
          <Text
            {...webDataSet({ bloomTabsLabel: '' })}
            numberOfLines={1}
            style={[labelTextStyle, textStyle]}
          >
            {label}
          </Text>
        )}
      </View>
      {showCount ? (
        <View
          style={{
            borderRadius: 4,
            paddingLeft: 4,
            paddingRight: 4,
            paddingTop: 1,
            paddingBottom: 1,
            backgroundColor: isSelected ? paint.countSelectedBackground : paint.countIdleBackground,
            opacity: isSelected ? 1 : 0.5,
          }}
        >
          <Text
            numberOfLines={1}
            style={{
              ...TYPE_SCALE['caption-1-medium'],
              color: isSelected ? paint.countSelectedForeground : paint.countIdleForeground,
            }}
          >
            {formatCount(resolvedCount)}
          </Text>
        </View>
      ) : null}
    </Pressable>
  );

  // The wrapper's only child is the press target unless there is a trailing node
  // (a fragment then), so what the strip measures stays one plain trigger.
  return (
    <View
      ref={nodeRef}
      onLayout={(e) => {
        const { x, width } = e.nativeEvent.layout;
        reportTriggerLayout(value, indicatorLayout(x, width));
      }}
      style={
        fullWidth || hasTrailing
          ? [
              fullWidth ? { flex: 1 } : null,
              hasTrailing ? { flexDirection: 'row', alignItems: 'center' } : null,
            ]
          : undefined
      }
    >
      {hasTrailing ? (
        <>
          {hoverLayer}
          {tab}
          <View
            style={[
              { flexShrink: 0, paddingRight: geometry.labelGap },
              disabled && { opacity: 0.5 },
            ]}
          >
            {trailing}
          </View>
        </>
      ) : (
        tab
      )}
    </View>
  );
};

const TabPanelComponent: React.FC<TabsContentProps> = ({ value, children, style }) => {
  const { selectedValue } = useTabsContext('TabsContent');
  if (value !== selectedValue) return null;

  return <View style={style}>{children}</View>;
};

export const Tabs = memo(TabsBarComponent);
Tabs.displayName = 'Tabs';

export const TabsTrigger = memo(TabComponent);
TabsTrigger.displayName = 'TabsTrigger';

export const TabsContent = memo(TabPanelComponent);
TabsContent.displayName = 'TabsContent';
