import { ScrollArea } from '../layout/ScrollArea.web';
import { useMenuDensity } from './use-menu-density';
import { MOTION_RECIPES } from '../motion/recipes';
import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import { surfaceStyle } from '../shapes/surface-style';
import { SURFACE_SHAPES } from '../design-tokens/shapes';
/**
 * The anchored surface every WEB fork of `Popover`, `DropdownMenu`,
 * `ContextMenu`, `Menubar` and `Select` renders. WEB ONLY — imported by
 * `.web.tsx` files and nothing else, which is why it names `../portal/index.web`
 * outright rather than relying on a platform extension.
 *
 * What it encodes, once, instead of five times:
 *
 *  - The portal body sits inside `<OverlayRoot>`, and that `OverlayRoot` is
 *    inside the visibility guard — so the surface's rank in `overlay/stack.ts` is
 *    taken on MOUNT and a menu opened from inside a dialog paints above it. No
 *    surface here carries a `zIndex` of its own.
 *  - The dismiss layer is the shared `<Backdrop>` with its blur and dim turned
 *    off: an anchored surface is not modal, so it gets a transparent hit box
 *    rather than the wash a Dialog or a sheet uses. Routing it through
 *    `Backdrop` (instead of a bare full-screen `Pressable`) is what keeps the
 *    `pointer-events` opt-in correct — the web `Portal` root is
 *    `pointer-events: none` and the property inherits.
 *  - Placement goes through `overlay/dropdown-placement`, which fits, flips and
 *    clamps on the axis `side` names and aligns-then-clamps on the other one.
 *  - The menu surfaces' geometry — radius, border width, inset — is
 *    `MENU_PANEL_CHROME` plus the density's padding, and their colours are
 *    inline from `menu-palette.ts`. The `popover` surface carries NO chrome of
 *    its own here: `popover/surface.ts` resolves the whole panel and hands it
 *    over as `style` (see that module).
 *
 * `alignOffset` is applied by SHIFTING THE ANCHOR before resolving, not by
 * nudging the result: the resolver's own clamp then still owns the align axis,
 * so an offset can never push the surface off the viewport edge. It shifts the
 * anchor on whichever axis `align` acts on — horizontal under a vertical `side`,
 * VERTICAL under `'left'`/`'right'`. Nudging the result, or hardcoding the
 * horizontal pair here, would silently move a submenu along the wrong axis.
 *
 * ── MOTION ───────────────────────────────────────────────────────────────────
 *
 * The one popover motion, on every surface: 150ms `ease-out`, fade +
 * `scale-95` + 2px blur, no slide, scaling from the corner nearest the trigger
 * — and the same shape reversed on the way out.
 *
 * Driven IMPERATIVELY from one shared value, which is the only mechanism
 * available here and is what both platform rules point at:
 *
 *  - A reanimated `entering` would have to be a PREDEFINED builder, and no
 *    predefined builder combines a fade with a scale and a slide. A custom
 *    `Keyframe` or custom builder additionally schedules a cleanup that PINS the
 *    element (`position: absolute` + a frozen box) at `duration × 5`.
 *  - A reanimated `exiting` is not available at all: it animates a CLONE
 *    appended to the element's parent, and this whole portal subtree unmounts
 *    together, so there is no surviving parent to hold one. `Dialog.web.tsx`
 *    reached the same conclusion from the other direction (`removeChild` throws
 *    on a concurrent unmount) and keeps its own node mounted through the exit,
 *    which is what the `phase` machine below does.
 *
 * `progress` is listed in `useAnimatedStyle`'s deps, and that is what makes it
 * tick: with no worklets babel plugin — the production reality for every Oxy
 * RN-Web app — a mapper subscribes to the shared values in its DEPS ARRAY rather
 * than to the ones it reads, so an omitted value runs the mapper once and
 * freezes it.
 */
import React, {
  type ComponentRef,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { Backdrop, OverlayRoot } from '../overlay';
import {
  resolveDropdownPlacement,
  resolvePlacementBounds,
  type DropdownPlacement,
} from '../overlay/dropdown-placement';
import { usePlacementBoundary } from '../overlay/placement-boundary';
import { useSurfaceMaterial } from '../surface/use-surface-material.web';
import { surfacePresenceStyle, useSurfacePresenceContent } from '../surface/use-surface-presence';
import { Portal } from '../portal/index.web';
import { AriaView } from '../styles/aria-hosts';
import { SurfaceLevelProvider, surfaceFillVars, useSurfaceFill } from '../styles/surface-levels';
import { webDataSet } from '../styles/web-data';
import { clamp } from '../styles/clamp';
import { WEB_OVERFLOW_CLIP, WEB_POSITION_FIXED, type WebCssStyle } from '../styles/web-view-style';
import {
  DEFAULT_ALIGN_OFFSET,
  DEFAULT_SIDE_OFFSET,
  MENU_MOTION_BLUR,
  MENU_MOTION_DURATION,
  MENU_MOTION_EASING,
  MENU_MOTION_SCALE_FROM,
  VIEWPORT_GUTTER,
} from './constants';
import { parseRgba } from '../theme/color-utils';
import { useMenuPalette } from './menu-palette';
import { pushFloatingEscape } from './escape-stack';
import { FloatingTreeProvider, useFloatingTree } from './floating-tree';
import type { FloatingPanelProps, FloatingSide } from './types';
import { observeSize, observeViewportChanges, rectOf } from './use-anchor-rect';
import { useFrameThrottle } from './use-frame-throttle';
import { useCommonMessages } from '../locale/common-messages';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

/**
 * The one node: the panel's own chrome, the caller's style, the computed
 * position and the motion transform all land on it. Built once at module scope,
 * because an element type constructed during render remounts its subtree every
 * time. Same pattern, and the same reason, as `button/Button.tsx`.
 */
const PANEL_CURVE = surfaceStyle({ curve: SURFACE_SHAPES.menu.curve });

/** `AriaView` for its `listbox` role, which React Native's `Role` lacks. */
const AnimatedPanel = Animated.createAnimatedComponent(AriaView);

/** The hook the surface material's stylesheet paints the panel through (`useSurfaceMaterial`). */
const MATERIAL_HOOK = webDataSet({ 'bloom-floating-surface': '' });

/** Tailwind v4 `ease-out`, the menu curve. */
const MENU_EASING = Easing.bezier(...MENU_MOTION_EASING);

/**
 * The ONE motion every anchored surface runs: 150ms `ease-out`, fade +
 * `scale-95` + 2px blur, no slide, scaling from the corner nearest the
 * trigger, and the same shape reversed on the way out. It was written out
 * three times, once per surface, with only the chrome differing — three
 * spellings of one decision, any of which could be edited alone.
 */
const MENU_MOTION = {
  duration: MENU_MOTION_DURATION,
  easing: MENU_EASING,
  scaleFrom: MENU_MOTION_SCALE_FROM,
  slide: 0,
  blur: MENU_MOTION_BLUR,
} as const;

/**
 * The menu and listbox panel chrome: a 16px corner and a 1px border, clipped
 * (`overflow: clip` with a 1px margin, so the border's antialiased edge is not
 * cut), and never wider than the viewport less 16px a side. Density supplies the
 * padding; colours come from `menu-palette.ts`. `popover` carries NO chrome of
 * its own here, because `popover/surface.ts` resolves the whole panel and hands
 * it over as `style`.
 */
const MENU_PANEL_CHROME: WebCssStyle & { overflowClipMargin: string } = {
  overflow: WEB_OVERFLOW_CLIP,
  overflowClipMargin: '1px',
  borderRadius: 16,
  borderStyle: 'solid',
  borderWidth: 1,
  maxWidth: 'calc(100vw - 32px)' as WebCssStyle['maxWidth'],
};

const SURFACE = {
  popover: { ...MENU_MOTION, panel: null },
  menu: { ...MENU_MOTION, panel: MENU_PANEL_CHROME },
  listbox: { ...MENU_MOTION, panel: MENU_PANEL_CHROME },
} as const;

/**
 * `closed` renders nothing; `closing` keeps the panel mounted and frozen in
 * place while it animates out, then falls back to `closed`.
 */
type Phase = 'closed' | 'open' | 'closing';

/**
 * Which side of the anchor the surface ACTUALLY landed on, read back from the
 * resolved position rather than from the requested `side` — the resolver flips
 * when the preferred side does not fit, and the slide and the transform origin
 * both have to describe where the panel is, not where it asked to be.
 */
function resolvedSide(
  requested: FloatingSide,
  placement: DropdownPlacement,
  anchorStart: number,
): FloatingSide {
  const horizontal = requested === 'left' || requested === 'right';
  if (horizontal) return placement.left >= anchorStart ? 'right' : 'left';
  return placement.top >= anchorStart ? 'bottom' : 'top';
}

/**
 * Did the surface land in the same place? A placement is two numbers, and while
 * the page scrolls most passes produce the two it already had — the trigger sits
 * in a fixed top toolbar, or in an ancestor the gesture is not scrolling.
 */
interface PanelPlacement extends DropdownPlacement {
  viewportHeight: number | null;
  narrowWidth: number | null;
}

function samePlacement(a: PanelPlacement | null, b: PanelPlacement | null): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.top === b.top &&
    a.left === b.left &&
    a.viewportHeight === b.viewportHeight &&
    a.narrowWidth === b.narrowWidth
  );
}

/** The corner the panel grows from: the one nearest its trigger. */
function transformOriginFor(side: FloatingSide, align: string): string {
  const cross = align === 'end' ? 'end' : align === 'center' ? 'center' : 'start';
  if (side === 'bottom' || side === 'top') {
    const y = side === 'bottom' ? 'top' : 'bottom';
    const x = cross === 'end' ? 'right' : cross === 'center' ? 'center' : 'left';
    return `${x} ${y}`;
  }
  const x = side === 'right' ? 'left' : 'right';
  const y = cross === 'end' ? 'bottom' : cross === 'center' ? 'center' : 'top';
  return `${x} ${y}`;
}

export function FloatingPanel({
  busy,
  nativeID,
  scrollRef,
  onMouseDown,
  contextRef,
  material: surfaceMaterial = 'surface',
  instant = false,
  open,
  anchor,
  side = 'bottom',
  align = 'start',
  sideOffset = DEFAULT_SIDE_OFFSET,
  alignOffset = DEFAULT_ALIGN_OFFSET,
  dismissible = true,
  modal = true,
  onDismiss,
  label,
  role,
  minWidth,
  maxWidth,
  defaultMinWidth,
  maxHeight,
  scroll = 'auto',
  onPointerEnter,
  onPointerLeave,
  style,
  testID,
  children,
  surface = 'popover',
  panelRef,
}: FloatingPanelProps) {
  const common = useCommonMessages();
  const parentFill = useSurfaceFill();
  const chrome = SURFACE[surface];
  const density = useMenuDensity();
  const { height: viewportHeight } = useWindowDimensions();
  const callerStyle = StyleSheet.flatten(style);
  const isMenuSurface = surface !== 'popover';
  const palette = useMenuPalette();
  const ownFill = StyleSheet.flatten(style)?.backgroundColor ?? palette.surface;
  const parsedFill = typeof ownFill === 'string' ? parseRgba(ownFill) : null;
  const publishedFill =
    typeof ownFill === 'string'
      ? resolveSurfaceMaterial({
          fill: ownFill,
          parentFill: parentFill,
          paint: surfaceMaterial !== 'flat',
        }).publishedFill
      : undefined;
  const materialStyle = useSurfaceMaterial(
    '[data-bloom-floating-surface]',
    'bloom-floating-surface-css',
    typeof ownFill === 'string' ? ownFill : 'transparent',
    surfaceMaterial !== 'flat',
    undefined,
    undefined,
    StyleSheet.flatten(style)?.borderRadius ??
      (surface === 'popover'
        ? undefined
        : density.desktop
          ? density.panelRadius
          : SURFACE_SHAPES.menu.radius),
  );
  const transparentFill = ownFill === 'transparent' || parsedFill?.a === 0;
  // The mounted panel as STATE, not a bare ref: placement has to measure it,
  // and `Portal` renders null on its first pass (it resolves its host in its own
  // layout effect), so the node lands one render after the panel mounts. An
  // effect keyed only on `open` would measure nothing.
  const [panelNode, setPanelNode] = useState<ComponentRef<typeof View> | null>(null);
  // The panel the trigger lives in, if any: the box this surface is fitted
  // against while it fits there (`resolvePlacementBounds`).
  const boundary = usePlacementBoundary();
  const [placement, setPlacement] = useState<PanelPlacement | null>(null);
  // What was last published, mirrored so a pass that resolves to the position
  // the panel already holds never reaches the dispatcher. Returning the current
  // state from a `setState` updater is not the same thing: React still
  // re-renders once before it bails out, which on a scroll is a render per frame
  // for a surface that did not move.
  const published = useRef<PanelPlacement | null>(null);
  const [phase, setPhase] = useState<Phase>(open ? 'open' : 'closed');
  const [lastOpen, setLastOpen] = useState(open);
  const still = usePrefersReducedMotion() || instant;
  const progress = useSharedValue(0);

  const panelRefRef = useRef(panelRef);
  panelRefRef.current = panelRef;
  const attach = useCallback((node: ComponentRef<typeof View> | null) => {
    setPanelNode(node);
    panelRefRef.current?.(node);
  }, []);
  // This panel and every surface opened from inside it, though each sits in a
  // portal of its own (`floating-tree.ts`).
  const { tree, owns } = useFloatingTree(panelNode as unknown as Node | null);

  const store = useCallback((next: PanelPlacement | null) => {
    if (samePlacement(published.current, next)) return;
    published.current = next;
    setPlacement(next);
  }, []);

  // `open` drives the phase; a close goes through `closing` so the exit has time
  // to run before the subtree leaves the tree.
  //
  // Adjusted DURING RENDER rather than in an effect, and that is load-bearing.
  // `useAnchorRect` clears the anchor from a LAYOUT effect, which schedules its
  // re-render before any passive effect runs — so an effect-driven phase would
  // leave one committed render where `phase` is still `'open'` and `anchor` is
  // already `null`. That render resolves the placement to nothing and returns
  // null, which unmounts the panel and takes the exit animation with it.
  if (open !== lastOpen) {
    setLastOpen(open);
    // A surface that was never open has nothing to animate out — going through
    // `closing` there would mount an invisible panel for the exit's duration.
    setPhase(open ? 'open' : phase === 'open' ? 'closing' : 'closed');
  }

  useEffect(() => {
    if (phase !== 'closing') return;
    // Deliberately the SAME constant the exit animates over, so the unmount can
    // never land before the animation finishes or long after it.
    const timer = setTimeout(() => setPhase('closed'), still ? 0 : chrome.duration);
    return () => clearTimeout(timer);
  }, [phase, still, chrome.duration]);

  // ONE pass of the placement: two forced layout reads (`getBoundingClientRect`
  // and the `offset*` pair) and, at most, one state update. Split out of the
  // effect that used to own it so the listeners below can be registered once and
  // still call the CURRENT closure.
  const resolve = useCallback(() => {
    // While closing, the panel holds the position it was last placed at: the
    // anchor is already gone (`useAnchorRect` clears it on close) and a
    // re-resolve would snap the surface somewhere else mid-exit.
    if (phase === 'closing') return;
    // react-native-web resolves a `View` ref to the DOM element itself. Read
    // through the one method needed rather than asserting the whole
    // `HTMLElement` interface, and capture it as a local so the narrowing holds
    // below — a property check does not survive into a closure.
    const element = panelNode as unknown as {
      getBoundingClientRect?: () => DOMRect;
      offsetWidth?: number;
      offsetHeight?: number;
    } | null;
    const measure = element?.getBoundingClientRect;
    if (
      phase !== 'open' ||
      !anchor ||
      typeof window === 'undefined' ||
      typeof measure !== 'function'
    ) {
      store(null);
      return;
    }

    const box = measure.call(element);
    // The LAYOUT box, not the visual one. `getBoundingClientRect` reports the
    // TRANSFORMED rectangle, and this panel is measured while its own enter is
    // still at `scale(0.95)` — so the rect is 5% small. `far` placements never
    // read the extent and looked perfect; the FLIPPED and `align="end"` ones
    // do, and were out by 5% of the surface. Measured: a 256px sub-panel read
    // as 243.2 and flipped 12.8px over its parent. `offsetWidth`/`offsetHeight`
    // are the untransformed border box, integer-rounded, which is the right
    // precision for a fit/flip decision. The rect is still the fallback for a
    // non-DOM node (a jsdom stub has neither).
    const layoutWidth = element?.offsetWidth ?? box.width;
    const layoutHeight = element?.offsetHeight ?? box.height;
    // Measured BEFORE `minWidth` is applied, so the laid-out surface can only
    // be wider than the box read here — and a wider surface wraps less, so the
    // measured height is an upper bound. Erring that way flips early in a tie,
    // never late. The panel's own `min-w-*` CLASS is already in the box, since
    // a stylesheet rule applies before a layout effect can read the node.
    const width = Math.max(layoutWidth, minWidth ?? 0);
    // The align axis is the one `side` does not name.
    const alignsVertically = side === 'left' || side === 'right';
    const shiftY = alignsVertically ? alignOffset : 0;
    const shiftX = alignsVertically ? 0 : alignOffset;
    // Desktop scrollbars belong to the layout viewport. Only a separately reduced or
    // panned visual viewport (system keyboard, pinch zoom) changes the anchor's bounds.
    const available = window.visualViewport;
    const documentRoot = document.documentElement;
    const visual =
      available &&
      (available.offsetLeft !== 0 ||
        available.offsetTop !== 0 ||
        available.width + 1 < (documentRoot.clientWidth || window.innerWidth) ||
        available.height + 1 < (documentRoot.clientHeight || window.innerHeight))
        ? available
        : null;
    const left = visual?.offsetLeft ?? 0;
    const top = visual?.offsetTop ?? 0;
    const viewport = {
      left,
      top,
      width: visual?.width ?? window.innerWidth,
      height: visual?.height ?? window.innerHeight,
    };
    // Client rects and CSS fixed positions can use different origins on a panned
    // mobile viewport. The actual fixed portal at (0,0) gives us the conversion.
    const origin =
      left || top ? document.getElementById('bloom-portal-root')?.getBoundingClientRect() : null;
    const originX = origin?.left ?? 0;
    const originY = origin?.top ?? 0;
    const fitted = rectOf(boundary?.current as ComponentRef<typeof View> | null);
    const narrowWidth =
      viewport.width < window.innerWidth ? Math.max(0, viewport.width - 2 * VIEWPORT_GUTTER) : null;
    const size = {
      width: Math.min(width, narrowWidth ?? Infinity),
      height: visual
        ? Math.min(layoutHeight, Math.max(0, viewport.height - 2 * VIEWPORT_GUTTER))
        : layoutHeight,
    };
    const positioned = {
      top: anchor.top - originY + shiftY,
      bottom: anchor.bottom - originY + shiftY,
      left: anchor.left - originX + shiftX,
      right: anchor.right - originX + shiftX,
    };
    const next = resolveDropdownPlacement({
      anchor: visual
        ? {
            top: clamp(positioned.top, top, top + viewport.height),
            bottom: clamp(positioned.bottom, top, top + viewport.height),
            left: clamp(positioned.left, left, left + viewport.width),
            right: clamp(positioned.right, left, left + viewport.width),
          }
        : positioned,
      size,
      bounds: resolvePlacementBounds({
        boundary: fitted && {
          top: fitted.top - originY,
          bottom: fitted.bottom - originY,
          left: fitted.left - originX,
          right: fitted.right - originX,
        },
        viewport,
        size,
        gutter: VIEWPORT_GUTTER,
      }),
      offset: sideOffset,
      gutter: VIEWPORT_GUTTER,
      align,
      side,
    });
    // A scroll that did not move this surface resolves to the same two numbers,
    // and storing a NEW object for them would re-render the panel and rebuild
    // its motion style for a position it already holds. Dropping the update is
    // what makes a settled panel free to scroll past.
    store({ ...next, viewportHeight: visual?.height ?? null, narrowWidth });
  }, [store, phase, anchor, panelNode, boundary, side, align, sideOffset, alignOffset, minWidth]);

  // Coalesced to one pass per frame: a scroll gesture dispatches a stream of
  // events (one per nested scroller, several per frame) and the browser paints
  // once between them.
  // No cancel needed on close: `resolve` is guarded by `phase`, so a frame that
  // lands after the panel left `'open'` either holds the exit's position or
  // clears a placement that is already null.
  const [schedule] = useFrameThrottle(resolve);

  // Whenever an INPUT changes — the anchor moved, the side flipped, the panel
  // node arrived — the pass runs SYNCHRONOUSLY, before paint, so the surface is
  // never painted a frame behind the thing it is anchored to.
  useLayoutEffect(() => {
    resolve();
  }, [resolve]);

  // Registered ONCE per open. `schedule` is stable for the panel's whole life,
  // so a re-measurement no longer detaches and re-attaches this pair — which it
  // did on every scroll event, because the effect that read the anchor was also
  // the effect that owned the listeners.
  useEffect(() => {
    if (phase !== 'open' || typeof window === 'undefined') return;
    const unobserveViewport = observeViewportChanges(schedule);
    // A panel resized by its divider moves the box the surface is fitted
    // against without a window `resize` or a `scroll`.
    const fitted = observeSize(boundary?.current, schedule);
    return () => {
      unobserveViewport();
      fitted?.disconnect();
    };
  }, [phase, schedule, boundary]);

  // The surface's own size decides where it goes (a side flips, an `end` or
  // `center` alignment offsets by it), and it can change after it was placed:
  // its text's web font lands, its content changes. It is re-placed then, as
  // `useAnchorRect` re-measures a trigger that changed size. Its own effect: the
  // panel node lands a render after the panel mounts, and the listeners above
  // stay registered once per open.
  useEffect(() => {
    if (phase !== 'open') return;
    const own = observeSize(panelNode, schedule);
    return () => own?.disconnect();
  }, [phase, schedule, panelNode]);

  // Where the panel ended up, which is what both the slide and the origin
  // describe. Held across the exit with the placement itself.
  const landed = useMemo(() => {
    if (!placement || !anchor) return null;
    const horizontal = side === 'left' || side === 'right';
    const resolved = resolvedSide(side, placement, horizontal ? anchor.right : anchor.bottom);
    return { side: resolved, origin: transformOriginFor(resolved, align) };
  }, [placement, anchor, side, align]);

  // Once placed in an open phase, the panel keeps that placement until it closes.
  // A re-measure can resolve to nothing for a frame (the anchor is re-read, the
  // panel node is replaced); without this the panel jumped back to its anchor and
  // its material faded out and in again for that frame — a visible flicker.
  const [placedAt, setPlacedAt] = useState<PanelPlacement | null>(null);
  if (phase === 'open' && placement && placement !== placedAt) setPlacedAt(placement);
  if (phase === 'closed' && placedAt) setPlacedAt(null);
  const shownPlacement = placement ?? (phase === 'closed' ? null : placedAt);

  const heightCeiling = Math.max(
    0,
    Math.min(
      (shownPlacement?.viewportHeight ?? viewportHeight) - VIEWPORT_GUTTER * 2,
      maxHeight ?? Infinity,
      typeof callerStyle?.maxHeight === 'number' ? callerStyle.maxHeight : Infinity,
    ),
  );
  const narrowWidth = shownPlacement?.narrowWidth;
  const visualWidth =
    narrowWidth == null
      ? null
      : {
          minWidth: Math.min(
            narrowWidth,
            typeof callerStyle?.minWidth === 'number'
              ? callerStyle.minWidth
              : (minWidth ?? defaultMinWidth ?? 0),
          ),
          maxWidth: Math.min(
            narrowWidth,
            typeof callerStyle?.maxWidth === 'number'
              ? callerStyle.maxWidth
              : (maxWidth ?? Infinity),
          ),
        };

  const [held, setHeld] = useState(landed);
  if (landed && landed !== held) setHeld(landed);
  const geometry = landed ?? held;

  const slideX =
    geometry?.side === 'right' ? -chrome.slide : geometry?.side === 'left' ? chrome.slide : 0;
  const slideY =
    geometry?.side === 'bottom' ? -chrome.slide : geometry?.side === 'top' ? chrome.slide : 0;

  // The one imperative drive. It only starts once a placement exists, so the
  // panel never paints a frame at the wrong position — before that `progress` is
  // 0, which is also fully transparent.
  useEffect(() => {
    if (phase === 'open') {
      if (!placement) return;
      progress.value = still
        ? 1
        : withTiming(1, {
            ...MOTION_RECIPES.present,
            duration: chrome.duration,
            easing: chrome.easing,
          });
      return;
    }
    if (phase === 'closing') {
      progress.value = still
        ? 0
        : withTiming(0, {
            ...MOTION_RECIPES.dismiss,
            duration: chrome.duration,
            easing: chrome.easing,
          });
      return;
    }
    progress.value = 0;
  }, [phase, placement, still, progress, chrome]);

  // `progress`, `slideX` and `slideY` are ALL in the deps: the shared value
  // because that is what subscribes the mapper to it without the worklets babel
  // plugin, and the two numbers because the mapper closes over them.
  //
  // The panel itself only MOVES: an opacity or a filter on it (even
  // `blur(0px)`) would make it a backdrop root and cut its material's blur off
  // for the whole fade. Its layers fade through the presence variables and its
  // rows through `useSurfacePresenceContent`, which also carries the menu's
  // `blur-[2px]` → none on each row that holds no material of its own.
  const scaleFrom = chrome.scaleFrom;
  const blurFrom = chrome.blur;
  const motionStyle = useAnimatedStyle(
    () => ({
      transform: [
        { translateX: slideX * (1 - progress.value) },
        { translateY: slideY * (1 - progress.value) },
        { scale: scaleFrom + (1 - scaleFrom) * progress.value },
      ],
    }),
    [progress, slideX, slideY, scaleFrom],
  );
  const present = phase === 'open' && shownPlacement !== null;
  const presenceMs = still ? 0 : chrome.duration;
  const presenceStyle = surfacePresenceStyle(present ? 1 : 0, presenceMs);
  useSurfacePresenceContent(panelNode, {
    presence: present ? 1 : 0,
    duration: presenceMs,
    blur: blurFrom,
  });

  // Escape dismisses the INNERMOST open surface and nothing under it — a Select
  // inside a Dialog closes its list, not the dialog (`escape-stack.ts`). The
  // entry is taken once per open and calls the CURRENT `onDismiss` through a
  // ref: re-pushing it whenever the callback's identity changed would move a
  // re-rendered parent menu above its own open submenu.
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  useEffect(() => {
    if (phase !== 'open' || !dismissible || typeof document === 'undefined') return;
    return pushFloatingEscape(() => onDismissRef.current());
  }, [phase, dismissible]);

  // The NON-modal outside press. Deliberately `pointerdown` in the CAPTURE
  // phase and never `preventDefault`: the surface has to be gone before the
  // click resolves, and the click itself has to carry on to whatever is under
  // it. "Outside" is outside this panel AND every surface opened from inside
  // it: a sub-menu's flyout is a panel in a portal of its own, and a press on
  // its row read as outside closed the menu before the click could choose the
  // row (`floating-tree.ts`). The anchor is excluded by GEOMETRY rather than by
  // node, because a context menu's anchor is a bare point with no element
  // behind it — and excluding it is what lets a trigger keep toggling its own
  // surface closed instead of reopening it after this handler shut it.
  useEffect(() => {
    if (phase !== 'open' || !dismissible || modal || typeof document === 'undefined') return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && owns(target)) return;
      const context = contextRef?.current as unknown as Node | null;
      if (context && target && context.contains(target)) return;
      if (
        anchor &&
        event.clientX >= anchor.left &&
        event.clientX <= anchor.right &&
        event.clientY >= anchor.top &&
        event.clientY <= anchor.bottom
      ) {
        return;
      }
      onDismiss();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [phase, dismissible, modal, onDismiss, owns, anchor, contextRef]);

  if (phase === 'closed') return null;
  if (phase === 'open' && !anchor) return null;

  return (
    <Portal>
      <OverlayRoot>
        {dismissible && modal && phase === 'open' ? (
          <Backdrop
            style={styles.backdrop}
            onPress={onDismiss}
            // An anchored surface dims nothing: this layer exists only to catch
            // the outside press. `Backdrop` still owns the pointer-events
            // contract, which is the whole reason it is not a bare Pressable.
            blurIntensity={0}
            dimOpacity={0}
            accessibilityLabel={common.dismiss}
          />
        ) : null}
        <AnimatedPanel
          collapsable={false}
          nativeID={nativeID}
          aria-busy={busy}
          {...(onMouseDown ? { onMouseDown } : {})}
          ref={attach}
          role={role}
          aria-label={label}
          testID={testID}
          onPointerEnter={onPointerEnter}
          onPointerLeave={onPointerLeave}
          {...(surfaceMaterial !== 'flat' ? MATERIAL_HOOK : null)}
          style={[
            chrome.panel,
            isMenuSurface ? density.panelStyle : null,
            // The family's floor, under everything that sets a width.
            defaultMinWidth === undefined ? null : { minWidth: defaultMinWidth },
            styles.panel,
            PANEL_CURVE,
            surfaceFillVars(publishedFill),
            // `bg-background-primary-default border-border-button-default
            // shadow-dropdown`, resolved from the theme. Inline, and BEFORE the
            // caller's `style`, which still overrides it.
            // A desktop platform's menu: a 10px corner and no 266px floor (its
            // rows set its width), before the caller's own.
            isMenuSurface && density.desktop
              ? {
                  borderRadius: density.panelRadius,
                  ...(minWidth === undefined ? { minWidth: density.minWidth } : null),
                }
              : null,
            isMenuSurface
              ? {
                  backgroundColor: palette.surface,
                  borderColor: surfaceMaterial === 'flat' ? palette.border : 'transparent',
                  boxShadow: present ? palette.shadow : 'none',
                  transitionProperty: 'box-shadow',
                  transitionDuration: `${still ? 0 : chrome.duration}ms`,
                  transitionTimingFunction: 'ease-out',
                }
              : null,
            {
              // Before the first measurement the panel sits at the anchor, on
              // the side it will end up on — so the box it is measured in is
              // already the shape it will be laid out at. It is invisible until
              // then because `progress` is still 0.
              left:
                shownPlacement?.left ??
                (anchor
                  ? side === 'right'
                    ? anchor.right + sideOffset
                    : side === 'left'
                      ? anchor.left - sideOffset
                      : anchor.left
                  : 0),
              top:
                shownPlacement?.top ??
                (anchor
                  ? side === 'left' || side === 'right'
                    ? anchor.top
                    : anchor.bottom + sideOffset
                  : 0),
              minWidth,
              maxWidth,
              transformOrigin: geometry?.origin,
              // A closing panel is inert: the row under the pointer must not be
              // pressable while it fades, and the press has to reach the app.
              pointerEvents: phase === 'open' ? 'auto' : 'none',
            },
            motionStyle,
            presenceStyle,
            style,
            materialStyle,
            visualWidth,
            { maxHeight: heightCeiling },
          ]}
        >
          {/*
            The panel IS a surface, so it publishes the rung its children sit on.
            Without it a `TextField` inside a menu or popover stepped off the PAGE
            and landed on the panel's own fill — 1.000:1, no shell at all
            (`styles/surface-levels.ts`).

            Level 1 for EVERY surface, not only `isMenuSurface`: that flag says
            who PAINTS the chrome (`popover` resolves its own in
            `popover/surface.ts`), not whether there is one. Keying the rung off
            it published level 0 inside a popover, which is the case the ladder
            exists for.
          */}
          <SurfaceLevelProvider level={transparentFill ? 0 : 1} fill={publishedFill}>
            <FloatingTreeProvider value={tree}>
              <View style={styles.content}>
                {scroll === 'external' ? (
                  children
                ) : (
                  <ScrollArea
                    ref={scrollRef}
                    style={{ flexShrink: 1, minHeight: 0 }}
                    contentContainerStyle={{
                      gap: callerStyle?.gap ?? density.gap,
                    }}
                    keyboardShouldPersistTaps="handled"
                  >
                    {children}
                  </ScrollArea>
                )}
              </View>
            </FloatingTreeProvider>
          </SurfaceLevelProvider>
        </AnimatedPanel>
      </OverlayRoot>
    </Portal>
  );
}

const styles = StyleSheet.create({
  content: { flexShrink: 1, minHeight: 0 },
  backdrop: {
    position: WEB_POSITION_FIXED,
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    // Opt back in from the Portal root's `pointer-events: none`.
    pointerEvents: 'auto',
  },
  // `position: fixed`, with the `left` / `top` the resolver computes.
  panel: {
    position: WEB_POSITION_FIXED,
  },
});
