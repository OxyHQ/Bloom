import { OxyClose as DismissActionIcon } from '../icons/oxy/OxyClose';
import { WindowSafeAreaInsetsContext } from '../layout/safe-area-ownership';
import React, {
  useEffect,
  useCallback,
  useLayoutEffect,
  useImperativeHandle,
  useMemo,
  useContext,
  useRef,
  useState,
  useId,
  type ComponentType,
  type ComponentRef,
} from 'react';
import { Platform, ScrollView, View, type View as NativeView, type ViewStyle } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { NO_SAFE_AREA_INSETS } from '../hooks/use-css-safe-area-insets';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  runOnJS,
} from 'react-native-reanimated';
import { ContentPanelNestingContext } from '../content-panel/context';
import type { ContentPanelProps } from '../content-panel/types';
import type { DialogProps } from '../dialog/types';
import { useDialogControl, useDialogContext } from '../dialog/context';
import { Button } from '../button';
import { useCommonMessages } from '../locale/common-messages';
import type { BloomColorScopeProps } from '../theme/color-scope/ColorScope';
import type { ScrollAreaProps, ScrollBarProps } from '../layout/types';
import type { useScrollRestoration as UseScrollRestoration } from '../scroll/use-scroll-restoration';
import { AppShellRegionContext, useAppShellRegion } from '../layout/app-shell-region';
import { BottomEdgeProvider, useBottomEdgeInset } from '../layout/bottom-edge';
import { ScrollMetricsContext } from '../layout/scroll-metrics';
import { ScrollOffsetProvider } from '../layout/scroll-offset';
import { ScreenScope } from '../layout/screen-scope';
import { useOptionalScrollRestorationContext } from '../scroll/context';
import { ScreenContext } from '../screen/context';
import { ScreenReselectScope } from '../screen/reselect';
import { ScreenHostContext } from '../screen/context';
import { PanelScreenHost } from './PanelScreenHost';
import type { ScreenProps } from '../screen/types';
import { ResizeHandle } from '../layout/ResizeHandle';
import { PanelErrorBoundary } from '../error-boundary/PanelErrorBoundary';
import { PANEL_EXIT_MS, PANEL_LAYOUT_MS, animatePanelFlex } from './panel-motion';
import { panelGeometryTransitions } from './panel-transitions';
import { usePanelExitCompletion } from './use-panel-exit-completion';
import { UNSET } from '../styles/animated-style';
import { useMeasuredSizeClass, useWindowSizeWhile } from '../hooks/use-width-class';
import { IS_WEB } from '../styles/platform';
import { surfacePresenceStyle, useSurfacePresenceContent } from '../surface/use-surface-presence';
import { useIsRtl } from '../hooks/use-is-rtl';
import { useColorTokens } from '../theme/color-tokens';
import type { WebCssStyle } from '../styles/web-view-style';
import {
  webViewportHeightMinus,
  WEB_DISPLAY_GRID,
  WEB_POSITION_STICKY,
} from '../styles/web-view-style';
import { useShellLayoutReady } from './use-shell-viewport';
import { Text } from '../typography/Typography';
import { PanelOrderBoundary } from './PanelOrderBoundary';
import type { PanelReorderHost, PanelReorderScroll } from './use-panel-reorder';
import { usePanelReorder } from './use-panel-reorder';
import { PanelReorderHandle } from './PanelReorderHandle';
import { usePanelReveal } from './use-panel-reveal';
import { usePanelResize, type PanelResizePreview } from './use-panel-resize';
import { useRoomChanged } from './use-room-changed';
import {
  PanelCssContext,
  PanelResponsiveScopeContext,
  panelCssScope,
  panelLayoutCss,
} from './panel-layout-css';
import { ServerStyleSheet } from '../styles/ServerStyleSheet';
import {
  AppShellPanelContext,
  PanelScrollContainerContext,
  ShellColorClaimContext,
  type ColorClaim,
} from './context';
import { useLatestClaim } from '../hooks/use-latest-claim';
import type { ProfileColor } from '../theme/color-presets';
import { PlacementBoundaryContext } from '../overlay/placement-boundary';
import { PanelNavigation, PanelScrollScope } from './PanelNavigation';
import {
  applyPanelSpans,
  isFlexiblePanel,
  panelWindowChrome,
  panelForAxis,
  eligiblePanels,
  panelLayoutMinimum,
  panelLayoutWidthThresholds,
  resolvePanelAxis,
  resolvePanelFlex,
  splitPairSpans,
  type PanelFlexTrack,
} from './panel-layout';
import { PanelDropProvider, PanelDropZones, usePanelDropCoordinator } from './PanelDropZones';
import { RetainedPanelLayout } from './RetainedPanelLayout';
import { PanelSessionProvider } from './panel-session';

// The document is one scroll owner. Transparent groups delegate its restoration
// down the primary branch instead of each layout restoring the same window.
const PanelDocumentRestorationContext = React.createContext(true);

/** A track the CSS compositor sizes: its flex values are the stylesheet's, never read. */
const CSS_TRACK: Omit<PanelFlexTrack, 'id' | 'visible'> = {
  grow: 0,
  shrink: 1,
  basis: 0,
  min: 0,
  max: Number.POSITIVE_INFINITY,
  gap: 0,
};
/** A native view's synchronous layout read (React Native's DOM APIs), or a DOM node's. */
type MeasurableNode = { getBoundingClientRect?: () => { width: number; height: number } };
import { usePlatformWindow } from '../platform-surface/context';
import { useWindowChrome, WindowChromeProvider, type WindowChrome } from '../window/context';
import { windowEdgeTopCorners } from '../window/geometry';
import type {
  AppShellPanelDefinition,
  AppShellPanelLayout,
  PanelNavigationController,
} from './panel-layout-types';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';

/** How far a split's pill divider reaches into each pane beside its gap, px. */
const RESIZE_HANDLE_PANE_REACH = 2;

const AnimatedView = Animated.createAnimatedComponent(View);
const FILL: ViewStyle = {
  flexGrow: 1,
  flexShrink: 1,
  flexBasis: 'auto',
  minHeight: 0,
  minWidth: 0,
};
/** Document groups grow to their track's height while keeping their natural content height. */
const DOCUMENT_FILL: ViewStyle = { minWidth: 0, flexGrow: 1 };
/** A layout group: bounded on both axes, growing and shrinking from its content. */
const GROUP_BOX: ViewStyle = {
  minHeight: 0,
  minWidth: 0,
  alignSelf: 'stretch',
  flexGrow: 1,
  flexShrink: 1,
};
/** A row of panels: bounded, stretching them, growing into the group. */
const ROW_BOX: ViewStyle = { minHeight: 0, minWidth: 0, alignItems: 'stretch', flexGrow: 1 };
const ROW_VERTICAL: ViewStyle = { flexDirection: 'column' };
const ROW_HORIZONTAL: ViewStyle = { flexDirection: 'row' };
/** A document row keeps its content's size; a bounded one shares the group's. */
const ROW_NATURAL: ViewStyle = { flexShrink: 0 };
const ROW_SHARED: ViewStyle = { flexShrink: 1, flexBasis: 0 };

export interface PanelLayoutViewProps {
  layout: AppShellPanelLayout;
  shellWidth: number;
  /** Explicit unrestricted reading envelope from the root AppShell. */
  fillWidth?: boolean;
  /** JSX compatibility groups resolve eligibility against their own box. */
  eligibilityFromGroup?: boolean;
  gap: number;
  testID?: string;
}

/** Clearance extends the panel's existing material, like its transparent Screen. */
function DocumentPanelReserve({ height }: { height: number }) {
  return height > 0 ? (
    <View testID="app-shell-panel-reserve" style={{ height, flexShrink: 0 }} />
  ) : null;
}

/** Shared implementation for native and web; only material and scrollbar implementations differ. */
export function createPanelLayoutView(
  ContentPanel: ComponentType<ContentPanelProps>,
  ColorScope: ComponentType<
    Pick<BloomColorScopeProps, 'colorPreset' | 'seed' | 'asChild' | 'children'>
  >,
  ScrollArea: ComponentType<ScrollAreaProps>,
  ScrollBar: ComponentType<ScrollBarProps>,
  useScrollRestoration: typeof UseScrollRestoration,
  Dialog: ComponentType<DialogProps>,
  Screen: ComponentType<ScreenProps>,
) {
  function PanelDismissAction() {
    const surface = useDialogContext();
    const messages = useCommonMessages();
    return (
      <Button
        appearance="outline"
        tone="neutral"
        iconOnly
        icon={DismissActionIcon}
        size={32}
        accessibilityLabel={messages.close}
        onPress={() => surface.close()}
      />
    );
  }
  function PanelFloatingSurface({
    panel,
    open,
    children,
    onClosed,
    testID,
  }: {
    panel: AppShellPanelDefinition;
    open: boolean;
    onClosed: () => void;
    children: React.ReactNode;
    testID?: string;
  }) {
    const control = useDialogControl();
    const intent = useRef(open);
    intent.current = open;
    useEffect(() => {
      if (open) control.open();
      else control.close();
    }, [control, open]);
    return (
      <Dialog
        control={control}
        label={panel.floating!.label}
        placement={panel.floating?.placement ?? 'end'}
        maxHeightRatio={
          panel.floating?.placement === 'bottom' ? panel.floating.maxHeightRatio : undefined
        }
        width={panel.floating!.width ?? panel.width ?? 410}
        inset={{ top: 12, bottom: 12, left: 12, right: 12 }}
        scrollable={false}
        sizing="fill"
        contentPadding={0}
        testID={testID ? `${testID}-floating` : undefined}
        onClose={() => {
          // An explicit state close already belongs to the host. Only surface
          // dismissal reports a new intent, after Dialog's exit completes.
          if (intent.current) panel.floating!.onOpenChange(false);
          onClosed();
        }}
      >
        {children}
      </Dialog>
    );
  }
  function DocumentRestoration({ enabled }: { enabled: boolean }) {
    useScrollRestoration('window', { enabled });
    return null;
  }
  // Retain one host through split/deck changes. A fixed split is bounded and
  // cannot scroll. Its lists inherit the real outer owner instead of treating
  // the disabled host as a vertical scroller. Inactive decks retain ownership.
  function NativePanelViewport({
    ownsScroll,
    children,
    ...props
  }: ScrollAreaProps & { ownsScroll: boolean }) {
    const inherited = useContext(ScrollView.Context);
    return (
      <ScrollArea {...props}>
        <ScrollView.Context.Consumer>
          {(local) => (
            <ScrollView.Context.Provider value={ownsScroll ? local : inherited}>
              {children}
            </ScrollView.Context.Provider>
          )}
        </ScrollView.Context.Consumer>
      </ScrollArea>
    );
  }
  function Viewport({
    children,
    horizontal = false,
    enabled,
    active = true,
    document = false,
    testID,
    scrollRef,
    onScroll,
    bottomInset,
  }: {
    children: React.ReactNode;
    horizontal?: boolean;
    enabled: boolean;
    active?: boolean;
    document?: boolean;
    testID?: string;
    scrollRef?: React.MutableRefObject<unknown>;
    onScroll?: ScrollAreaProps['onScroll'];
    /** Bottom clearance for the scrolled content: the bar it scrolls under. */
    bottomInset?: number;
  }) {
    const own = useRef<unknown>(null);
    const node = scrollRef ?? own;
    const handle = useRef({ getScrollableNode: () => node.current as HTMLElement });
    if (Platform.OS === 'web')
      return (
        <View style={document ? DOCUMENT_FILL : FILL} testID={testID}>
          <View
            ref={(value) => {
              node.current = value;
            }}
            style={[
              document ? DOCUMENT_FILL : FILL,
              {
                overflowX: enabled ? (horizontal ? 'auto' : 'hidden') : 'visible',
                overflowY: enabled ? (horizontal ? 'hidden' : 'auto') : 'visible',
                paddingBottom: bottomInset,
              } as WebCssStyle,
            ]}
          >
            {children}
          </View>
          {enabled ? <ScrollBar target={handle} horizontal={horizontal} /> : null}
        </View>
      );
    // Keep the vertical host when the split changes axis. Android mounts a
    // different native component for a horizontal ScrollView.
    return (
      <NativePanelViewport
        ownsScroll={enabled}
        ref={(value) => {
          node.current = value;
        }}
        horizontal={enabled && horizontal}
        scrollEnabled={enabled && active}
        testID={testID}
        onScroll={onScroll}
        style={FILL}
        contentContainerStyle={{
          ...(enabled ? { flexGrow: 1 } : FILL),
          alignItems: 'stretch',
          paddingBottom: bottomInset,
        }}
      >
        {children}
      </NativePanelViewport>
    );
  }
  function PanelScroller({
    children,
    active,
    document,
    testID,
  }: {
    children: React.ReactNode;
    active: boolean;
    document: boolean;
    testID?: string;
  }) {
    const ref = useRef<unknown>(null);
    const binding = useScrollRestoration(document ? 'window' : ref, { enabled: active });
    const bottomEdge = useBottomEdgeInset();
    const region = useAppShellRegion();
    const underBar = !document && !!region?.underBottomBar;
    return (
      <Viewport
        enabled={!document}
        active={active}
        document={document}
        scrollRef={ref}
        onScroll={binding.onScroll}
        bottomInset={underBar ? bottomEdge : undefined}
        testID={testID}
      >
        <PanelScrollContainerContext.Provider value={document ? null : ref}>
          {children}
        </PanelScrollContainerContext.Provider>
      </Viewport>
    );
  }
  function PanelHost({
    panel,
    reorderHandle,
    registerReorder,
    transition,
    resizeHandle,
    cssScope,
    cssFraming,
    visibilityReady,
    index,
    getSize,
    vertical,
    naturalHeight,
    safeAreaTop,
    shellWidth,
    track,
    alone,
    document: documentFlow,
    documentRestorationOwner,
    joined,
    gap,
    onResize,
    onResizeStart,
    onResizeEnd,
    onNudge,
    registerResizePreview,
    hasNext,
    windowChrome,
    resized,
    testID,
  }: {
    panel: AppShellPanelDefinition;
    reorderHandle?: React.ReactNode;
    registerReorder: (id: string, host: PanelReorderHost) => () => void;
    transition: AppShellPanelLayout['transition'];
    resizeHandle: AppShellPanelLayout['resizeHandle'];
    cssScope: string | null;
    cssFraming: boolean;
    visibilityReady: boolean;
    index: number;
    getSize: () => number;
    vertical: boolean;
    naturalHeight: boolean;
    safeAreaTop: number;
    shellWidth: number;
    track: PanelFlexTrack;
    alone: boolean;
    document: boolean;
    documentRestorationOwner: boolean;
    joined: boolean;
    gap: number;
    onResize: (width: number) => void;
    onResizeStart: () => void;
    onResizeEnd: () => void;
    onNudge: (delta: number) => void;
    registerResizePreview: (preview: PanelResizePreview) => () => void;
    hasNext: boolean;
    /** The window's chrome this panel holds, if any (`panelWindowChrome`). */
    windowChrome: WindowChrome | null;
    /** This layout answers the group's room changing (`useRoomChanged`): no motion. */
    resized: boolean;
    testID?: string;
  }) {
    const layoutReady = useShellLayoutReady();
    // The context, never `useSafeAreaInsets()`, which throws outside a provider: an app at
    // whose root `AppShell` is mounted need not have one (`useShellInsets`), and has no insets.
    const safeArea = useContext(SafeAreaInsetsContext) ?? NO_SAFE_AREA_INSETS;
    const windowInsets = useContext(WindowSafeAreaInsetsContext) ?? safeArea;
    const inlineInsets = useMemo(
      () => ({ ...safeArea, top: safeAreaTop }),
      [safeArea, safeAreaTop],
    );
    // One tree whether or not the panel holds the window's chrome right now.
    const platformWindow = usePlatformWindow();
    const windowed = platformWindow != null;
    // Along the window's top edge the panel's top corners are concentric with
    // the window's own.
    const windowCorners =
      windowChrome != null && platformWindow != null
        ? windowEdgeTopCorners(platformWindow.metrics)
        : null;
    const panelRef = useRef<ComponentRef<typeof NativeView>>(null);
    const readSessionPresentation = useCallback(() => {
      const node = panelRef.current as unknown as HTMLElement | null;
      if (Platform.OS === 'web' && cssScope && node) {
        const floating = getComputedStyle(node).getPropertyValue('--bloom-panel-floating').trim();
        if (floating) return floating === '1' ? 'floating' : 'inline';
      }
      return track.floating ? 'floating' : 'inline';
    }, [cssScope, track.floating]);
    const dragOffset = useSharedValue(0);
    const dragLayer = useSharedValue(0);
    useEffect(
      () =>
        registerReorder(panel.id, {
          motion: { offset: dragOffset, layer: dragLayer },
          measure: () =>
            new Promise((resolve) => {
              if (!panelRef.current) {
                resolve(null);
                return;
              }
              panelRef.current.measureInWindow((x, y, width, height) =>
                resolve({ x, y, width, height }),
              );
            }),
          preview: (delta, dragged, reduced) => {
            dragOffset.value = dragged || reduced ? delta : withTiming(delta, { duration: 150 });
            dragLayer.value = dragged ? 3 : 1;
          },
          settle: (delta, reduced) => {
            if (reduced) {
              dragOffset.value = delta;
              return Promise.resolve(true);
            }
            return new Promise<boolean>((resolve) => {
              dragOffset.value = withTiming(delta, { duration: 150 }, (finished) => {
                runOnJS(resolve)(!!finished);
              });
            });
          },
          reset: () => {
            dragOffset.value = 0;
            dragLayer.value = 0;
          },
        }),
      [registerReorder, panel.id, dragOffset, dragLayer],
    );
    // Every key on every run (`styles/animated-style.ts`): a dragged track lands
    // back at no offset and at its resting stacking order.
    const restingZIndex = panel.resizable && hasNext && track.visible && !alone ? 1 : 0;
    const reorderStyle = useAnimatedStyle(
      () => {
        const offset = dragLayer.value ? dragOffset.value : 0;
        return {
          transform: vertical ? [{ translateY: offset }] : [{ translateX: offset }],
          zIndex: dragLayer.value || restingZIndex,
        };
      },
      IS_WEB ? [dragLayer, dragOffset, vertical, restingZIndex] : undefined,
    );
    const region = useAppShellRegion();
    const tokens = useColorTokens();
    const rtl = useIsRtl();
    // Only the web places a sticky panel from the viewport's height.
    const viewportHeight = useWindowSizeWhile(
      Platform.OS === 'web' && !!panel.sticky && documentFlow,
    ).height;
    const [stickyHeight, setStickyHeight] = useState(0);
    const document = documentFlow && !track.floating;
    const documentFrame = document && (!vertical || alone);
    // Under the bottom bar a side-by-side or lone panel reaches it: its content
    // clears the bar and drives it (the shell's navigation motion), and a group
    // inside it lays out under the bar as the shell's own group does. A stacked
    // one sits above the group viewport's own clearance.
    const underBar = !documentFrame && !!region?.underBottomBar && (!vertical || alone);
    const floatingOpen = !!track.floating && !!panel.floating?.open && panel.visible !== false;
    const sticky = !!panel.sticky && documentFrame;
    // A sticky context column owns one scrollport, even as a floating action
    // appears or disappears. Other sticky columns may follow the document.
    const clearance = panel.bottomClearance ?? 0;
    const boundedRail =
      sticky &&
      Platform.OS === 'web' &&
      !panel.group &&
      (clearance > 0 || (panel.role === 'context' && panel.scroll === 'content'));
    const plainRail = boundedRail && panel.appearance === 'plain' && panel.chrome === 'none';
    const parent = React.useContext(ScreenContext);
    const ancestorHost = useContext(ScreenHostContext);
    const active =
      panel.visible !== false &&
      (track.visible || floatingOpen) &&
      (parent?.active ?? true) &&
      ancestorHost.active;
    const screenRef = useRef<unknown>(null);
    const scrollY = useSharedValue(0);
    const contentHeight = useSharedValue(-1);
    const intrinsicContentHeight = useSharedValue(-1);
    const scrollViewportHeight = useSharedValue(0);
    const metrics = useMemo(
      () => ({
        scrollY,
        contentHeight,
        intrinsicContentHeight:
          panel.resizeMaxHeight === 'content' ? intrinsicContentHeight : undefined,
        viewportHeight: scrollViewportHeight,
      }),
      [scrollY, contentHeight, intrinsicContentHeight, scrollViewportHeight, panel.resizeMaxHeight],
    );
    const [screenColor, claimPanelColor] = useLatestClaim<ProfileColor>();
    const claimShellColor = useContext(ShellColorClaimContext);
    const claimColor = useCallback<ColorClaim>(
      (color) => {
        const releasePanel = claimPanelColor(color);
        const releaseShell = claimShellColor?.(color);
        return () => {
          releasePanel();
          releaseShell?.();
        };
      },
      [claimPanelColor, claimShellColor],
    );
    // A claimed colour, seed or preset, replaces the panel's own preset.
    const scopeColorPreset = screenColor ? screenColor.colorPreset : panel.colorPreset;
    const scopeSeed = screenColor?.seed;
    // The app's route Back passes through the panel; a panel `navigation`
    // history takes precedence over it where it can go back.
    const { back } = useContext(ScreenHostContext);
    const host = useMemo(
      () => ({
        active,
        sizing: naturalHeight || boundedRail ? ('content' as const) : ('fill' as const),
        back,
        restoresDocument: document,
        kind: (Platform.OS !== 'web' ? 'native' : document ? 'document' : 'element') as
          | 'native'
          | 'document'
          | 'element',
        scrollRef: screenRef,
        bottomBar: panel.bottomBar,
        bottomBarPlacement: panel.bottomBarPlacement,
        headerActions:
          reorderHandle || track.floating ? (
            <>
              {reorderHandle}
              {panel.headerActions}
              {track.floating ? <PanelDismissAction /> : null}
            </>
          ) : (
            panel.headerActions
          ),
        claimColor,
        metrics,
      }),
      [
        active,
        naturalHeight,
        boundedRail,
        back,
        document,
        metrics,
        panel.headerActions,
        reorderHandle,
        panel.bottomBar,
        panel.bottomBarPlacement,
        claimColor,
        track.floating,
      ],
    );
    const mounted = useRef(false);
    if (track.visible || floatingOpen || panel.keepMounted) mounted.current = true;
    const start = useRef(0);
    const reduced = usePrefersReducedMotion();
    // The track's flex along the group's axis (`resolvePanelFlex`), as shared
    // values: Yoga distributes room without a React sizing pass. Semantic
    // visibility changes and direct gestures update these declarative values.
    const grow = useSharedValue(track.grow);
    const basis = useSharedValue(track.basis);
    const min = useSharedValue(track.min);
    const max = useSharedValue(track.max);
    const leading = useSharedValue(track.gap);
    const opacity = useSharedValue(track.visible ? 1 : 0);
    const panelScale = useSharedValue(1);
    const lastHeight = useSharedValue(0);
    const lastWidth = useSharedValue(0);
    // A resize gesture holds the track at the size it drags to (a frozen
    // basis), and its commit lands at once: what it settled on is already drawn.
    const gestureHeld = useRef(false);
    useEffect(
      () =>
        registerResizePreview({
          read: () => {
            const box = (
              panelRef.current as unknown as MeasurableNode | null
            )?.getBoundingClientRect?.();
            return box
              ? vertical
                ? box.height
                : box.width
              : vertical
                ? lastHeight.value
                : lastWidth.value;
          },
          contentHeight:
            panel.resizeMaxHeight === 'content'
              ? (height) => {
                  const intrinsic = intrinsicContentHeight.value;
                  const viewport = scrollViewportHeight.value;
                  return intrinsic >= 0 && viewport > 0
                    ? Math.max(0, height - viewport) + intrinsic
                    : undefined;
                }
              : undefined,
          update: (size) => {
            gestureHeld.current = true;
            cancelAnimation(grow);
            cancelAnimation(basis);
            grow.value = 0;
            basis.value = size;
          },
        }),
      [
        registerResizePreview,
        grow,
        basis,
        vertical,
        panel.resizeMaxHeight,
        intrinsicContentHeight,
        scrollViewportHeight,
      ],
    );
    // The panel paints the material: on the web its fade is its presence, never
    // an opacity on the track above it (the CSS compositor does the same).
    const fadeMs =
      cssScope || reduced
        ? 0
        : transition === 'exit-before-enter'
          ? PANEL_EXIT_MS
          : PANEL_LAYOUT_MS;
    const { captureNativeCompletion, completeFloating } = usePanelExitCompletion({
      present: panel.visible !== false && (!track.floating || floatingOpen),
      floating: !!track.floating,
      css: !!cssScope,
      reducedMotion: reduced,
      owner: panelRef,
      onExitComplete: panel.onExitComplete,
    });
    useSurfacePresenceContent(cssScope ? null : panelRef, {
      presence: track.visible ? 1 : 0,
      duration: fadeMs,
      easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    });
    const page = track.retained === 'page';
    const column = track.retained === 'column';
    // A track a breakpoint changed lands at once, as a live resize lays a window
    // out; only a change of the layout itself moves. `resized` is read, not
    // followed: its turning back is no new geometry.
    // biome-ignore lint/correctness/useExhaustiveDependencies: `resized` qualifies the change
    useEffect(() => {
      if (cssScope) return;
      const held = gestureHeld.current;
      gestureHeld.current = false;
      animatePanelFlex(
        { grow, basis, min, max, gap: leading, opacity, scale: panelScale },
        {
          grow: track.grow,
          basis: track.basis,
          min: track.min,
          max: track.max,
          gap: track.gap,
          visible: track.visible,
        },
        transition === 'exit-before-enter',
        reduced || resized || held || (column && track.visible),
        track.floating ? undefined : captureNativeCompletion(),
      );
    }, [
      track.grow,
      track.basis,
      track.min,
      track.max,
      track.gap,
      track.visible,
      track.floating,
      column,
      panel.visible,
      grow,
      basis,
      min,
      max,
      leading,
      opacity,
      panelScale,
      transition,
      reduced,
      cssScope,
      captureNativeCompletion,
    ]);
    // Every key on every run (`styles/animated-style.ts`).
    // The track's basis is its main-axis SIZE (`width` across, `height` down)
    // under `flexBasis: auto`, never `flexBasis` itself: Fabric marks a node
    // whose style changed dirty without clearing the flex basis Yoga computed
    // for it, and Yoga reuses that for a definite `flexBasis` until it is
    // cleared, so a basis that changes between commits (a panel shown, a
    // resize handle dragged) kept its previous size. A definite size is read
    // again on every layout.
    const sizing = useAnimatedStyle(
      () =>
        cssScope
          ? {}
          : {
              // A retained page already owns 100% of the viewport. Animating its
              // flex weights makes Fabric remeasure text at near-zero width
              // on return, even though the first and last frames both fit.
              flexGrow: page ? 0 : grow.value,
              flexShrink: page ? 0 : track.shrink,
              flexBasis: 'auto' as const,
              ...(page
                ? {
                    width: '100%' as const,
                    height: '100%' as const,
                    minWidth: 0,
                    minHeight: 0,
                    maxWidth: UNSET,
                    maxHeight: UNSET,
                  }
                : vertical
                  ? {
                      width: '100%' as const,
                      // Before hydration (no viewport on the server) a shown track fills.
                      height:
                        !layoutReady && track.visible && !naturalHeight
                          ? ('100%' as const)
                          : (naturalHeight || track.basisAuto) && track.visible
                            ? ('auto' as const)
                            : !track.visible && document && opacity.value > 0.001
                              ? lastHeight.value
                              : basis.value,
                      minWidth: 0,
                      minHeight: min.value,
                      maxWidth: UNSET,
                      maxHeight: Number.isFinite(max.value) ? max.value : UNSET,
                    }
                  : {
                      width: !layoutReady && track.visible ? ('100%' as const) : basis.value,
                      height:
                        !track.visible && document
                          ? opacity.value > 0.001
                            ? lastHeight.value
                            : 0
                          : UNSET,
                      minWidth: min.value,
                      minHeight: 0,
                      maxWidth: Number.isFinite(max.value) ? max.value : UNSET,
                      maxHeight: !track.visible && opacity.value <= 0.001 ? 0 : UNSET,
                    }),
              marginInlineStart: vertical || page ? 0 : leading.value,
              marginTop: vertical ? leading.value : 0,
              // The returning page is already drawn when the outgoing one
              // begins to fade, even if it was removed in this commit.
              ...(IS_WEB ? null : { opacity: page && track.visible ? 1 : opacity.value }),
              transform: [{ scale: panelScale.value }],
            },
      IS_WEB
        ? [
            grow,
            basis,
            min,
            max,
            leading,
            opacity,
            panelScale,
            lastHeight,
            vertical,
            track.visible,
            page,
            track.shrink,
            track.basisAuto,
            document,
            cssScope,
            layoutReady,
            naturalHeight,
          ]
        : undefined,
    );
    // Legacy panel chrome/scroll props adapt to Screen; declarative routes own
    // their Screen directly, so the host never inserts an empty screen scope.
    const renderScreen = (content: React.ReactNode) =>
      panel.scroll === 'panel' || panel.header ? (
        <Screen
          active={active}
          header={panel.header}
          scroll={Platform.OS === 'web' && panel.scroll === 'panel' ? 'auto' : 'content'}
          documentScroll={document}
          navigationScope="shared"
          contentClearance={0}
          testID={testID ? `${testID}-scroll` : undefined}
        >
          {Platform.OS !== 'web' && panel.scroll === 'panel' ? (
            <PanelScroller
              active={active}
              document={document}
              testID={testID ? `${testID}-scroll` : undefined}
            >
              {content}
            </PanelScroller>
          ) : (
            content
          )}
        </Screen>
      ) : (
        <View style={FILL}>{content}</View>
      );
    // What the panel tells its content about itself, the same object while that
    // stays the same: the host draws again whenever its panel's content does,
    // and a value made inline would make React look for every reader below it.
    const isFramed = !plainRail && (region?.framed ?? true);
    const isPanelVisible = panel.visible !== false && track.visible;
    const isCssVisibility = !!cssScope;
    const panelValue = useMemo(
      () => ({
        id: panel.id,
        alone,
        framed: isFramed,
        cssVisibility: isCssVisibility,
        visible: isPanelVisible,
        active,
        visibilityReady,
      }),
      [panel.id, alone, isFramed, isCssVisibility, isPanelVisible, active, visibilityReady],
    );
    const floatingValue = useMemo(
      () => ({
        id: panel.id,
        alone: true,
        framed: true,
        visible: floatingOpen,
        active,
        visibilityReady,
        presentation: 'floating' as const,
      }),
      [panel.id, floatingOpen, active, visibilityReady],
    );
    const renderPanel = (content: React.ReactNode, navigation?: PanelNavigationController) => {
      const body = panel.group ? (
        <ScreenHostContext.Provider value={{ ...ancestorHost, active }}>
          {content}
        </ScreenHostContext.Provider>
      ) : (
        <>
          <ScreenScope
            inheritSafeArea
            inheritBottomEdge={document || underBar}
            inheritNavigation={underBar}
          >
            <PanelScreenHost value={navigation ? { ...host, navigation } : host}>
              <ScrollMetricsContext.Provider value={metrics}>
                <ScrollOffsetProvider value={scrollY}>
                  {windowed ? (
                    <WindowChromeProvider value={windowChrome}>{content}</WindowChromeProvider>
                  ) : (
                    content
                  )}
                </ScrollOffsetProvider>
              </ScrollMetricsContext.Provider>
            </PanelScreenHost>
          </ScreenScope>
          <DocumentPanelReserve
            height={boundedRail ? clearance : documentFrame ? (region?.bottomReserve ?? 0) : 0}
          />
        </>
      );
      const framed = region?.framed ?? true;
      const surface = panel.group ? (
        body
      ) : (
        <ContentPanel
          appearance={joined ? 'plain' : panel.appearance}
          chrome={panel.chrome}
          surfaceColor={panel.surfaceColor}
          framed={
            plainRail || joined || region?.presentation === 'continuous'
              ? false
              : cssScope && cssFraming
                ? true
                : framed
          }
          maskColor={region?.maskColor}
          errorBoundary={panel.errorBoundary}
          fill={boundedRail || (!document && !naturalHeight)}
          scrollable={boundedRail}
          overlaySizing={documentFrame && !boundedRail ? 'viewport' : 'panel'}
          overlayInset={documentFrame && !boundedRail ? region?.viewportInset : undefined}
          surfaceStyle={[
            panel.surfaceStyle,
            FILL,
            !boundedRail && clearance > 0 ? { marginBottom: clearance } : undefined,
            documentFrame && !sticky && region
              ? {
                  minHeight: webViewportHeightMinus(
                    region.viewportInset.top + region.viewportInset.bottom,
                  ),
                }
              : undefined,
            // Only along a window's top edge, so the style is unchanged elsewhere.
            ...(windowCorners ? [windowCorners] : []),
          ]}
          contentStyle={
            boundedRail
              ? [
                  FILL,
                  {
                    // Let an intrinsic Screen finish before the last-item
                    // reserve. A flex row can otherwise shrink under it.
                    display: WEB_DISPLAY_GRID,
                    gridTemplateColumns: 'minmax(0, 1fr)',
                    gridTemplateRows: 'max-content',
                    alignContent: 'flex-start',
                    scrollbarWidth: 'none',
                    scrollPaddingBottom: clearance,
                  } as WebCssStyle,
                ]
              : FILL
          }
        >
          {body}
        </ContentPanel>
      );
      const resizable = panel.resizable && hasNext && track.visible && !alone;
      return (
        <PanelSessionProvider
          presentation={track.floating ? 'floating' : 'inline'}
          active={active}
          readPresentation={readSessionPresentation}
        >
          <AnimatedView
            ref={panelRef}
            {...(cssScope
              ? { dataSet: { bloomPanelIndex: String(index), bloomPanelOwner: cssScope } }
              : {})}
            testID={testID}
            style={[
              {
                flexShrink: 0,
                minWidth: 0,
                minHeight: vertical && naturalHeight ? (panel.minHeight ?? 0) : 0,
                alignSelf: 'stretch',
              },
              sizing,
              !cssScope && IS_WEB ? surfacePresenceStyle(track.visible ? 1 : 0, fadeMs) : null,
              sticky
                ? {
                    position: WEB_POSITION_STICKY,
                    alignSelf: 'flex-start',
                    top: Math.min(
                      region?.viewportInset.top ?? 0,
                      viewportHeight -
                        stickyHeight -
                        (region?.viewportInset.bottom ?? 0) -
                        (region?.bottomReserve ?? 0),
                    ),
                  }
                : undefined,
              // Keep inactive pages out of flex distribution without taking
              // away their viewport, including during a keyboard resize.
              page && !track.visible ? { position: 'absolute', top: 0, start: 0 } : undefined,
              !track.visible ? { overflow: 'hidden' } : undefined,
              resizable ? { zIndex: 1 } : undefined,
              Platform.OS !== 'web' ? reorderStyle : undefined,
            ]}
            onLayout={
              cssScope && !sticky
                ? undefined
                : (event) => {
                    if (track.visible) {
                      lastHeight.value = event.nativeEvent.layout.height;
                      lastWidth.value = event.nativeEvent.layout.width;
                      if (sticky) setStickyHeight(event.nativeEvent.layout.height);
                    }
                  }
            }
            aria-hidden={!active ? true : undefined}
            {...(Platform.OS === 'web' && !active ? { inert: true } : null)}
            importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
            accessibilityElementsHidden={!active}
            pointerEvents={active ? 'auto' : 'none'}
          >
            {mounted.current && !track.floating ? (
              <AppShellPanelContext.Provider value={panelValue}>
                {/* Menus and popovers opened in here stay inside this panel while
                they fit in it (`overlay/placement-boundary`). */}
                <PlacementBoundaryContext.Provider value={panelRef}>
                  {/* A viewport mask may bleed past its own surface by a pixel. Bound
                that paint to this track so zero-gap neighbors keep their border.
                clip/visible preserves the document's vertical sticky scroll root. */}
                  <ColorScope colorPreset={scopeColorPreset} seed={scopeSeed} asChild>
                    <View
                      {...(cssScope && panel.keepMounted
                        ? { dataSet: { bloomPanelPage: '' } }
                        : {})}
                      testID={testID ? `${testID}-surface-bounds` : undefined}
                      style={[
                        FILL,
                        column &&
                        panel.minWidth !== undefined &&
                        panel.minWidth === panel.maxWidth &&
                        !panel.resizable
                          ? { minWidth: panel.minWidth }
                          : undefined,
                        boundedRail
                          ? ({
                              height: webViewportHeightMinus(
                                (region?.viewportInset.top ?? 0) +
                                  (region?.viewportInset.bottom ?? 0) +
                                  (region?.bottomReserve ?? 0),
                              ),
                            } as unknown as WebCssStyle)
                          : undefined,
                        !boundedRail && Platform.OS === 'web'
                          ? ((joined || document
                              ? { overflowX: 'clip', overflowY: 'visible' }
                              : {
                                  // Separated panels have the gap to themselves, and
                                  // their shadow falls into it. Chrome honours a clip
                                  // margin only when both axes clip; `clip` makes no
                                  // scroll container, so sticky content is unaffected.
                                  overflow: 'clip',
                                  overflowClipMargin: gap,
                                }) as unknown as WebCssStyle)
                          : undefined,
                      ]}
                    >
                      <SafeAreaInsetsContext.Provider value={inlineInsets}>
                        {surface}
                      </SafeAreaInsetsContext.Provider>
                    </View>
                  </ColorScope>
                </PlacementBoundaryContext.Provider>
              </AppShellPanelContext.Provider>
            ) : null}
            {track.visible && !track.floating ? (
              <PanelDropZones
                panelId={panel.id}
                fill={typeof panel.surfaceColor === 'string' ? panel.surfaceColor : undefined}
              />
            ) : null}
            {(joined || !framed) && (cssScope ? gap > 0 : track.gap > 0) ? (
              <View
                pointerEvents="none"
                testID={testID ? `${testID}-separator` : undefined}
                {...(cssScope ? { dataSet: { bloomPanelSeparator: cssScope } } : {})}
                style={
                  {
                    position: 'absolute',
                    ...(cssScope
                      ? {}
                      : vertical
                        ? { left: 0, right: 0, top: -track.gap, height: track.gap }
                        : { top: 0, bottom: 0, insetInlineStart: -track.gap, width: track.gap }),
                    backgroundColor: tokens.border,
                  } as WebCssStyle
                }
              />
            ) : null}
            {resizable ? (
              <View
                testID={testID ? `${testID}-resize-anchor` : undefined}
                pointerEvents="box-none"
                style={
                  {
                    position: 'absolute',
                    ...(vertical
                      ? { left: 0, right: 0, bottom: -gap / 2, height: 0 }
                      : { top: 0, bottom: 0, insetInlineEnd: -gap / 2, width: 0 }),
                  } as WebCssStyle
                }
              >
                <ResizeHandle
                  orientation={vertical ? 'horizontal' : 'vertical'}
                  variant={resizeHandle}
                  thickness={
                    resizeHandle === 'pill' ? gap + 2 * RESIZE_HANDLE_PANE_REACH : undefined
                  }
                  label={panel.resizeLabel}
                  testID={testID ? `${testID}-divider` : undefined}
                  onResizeStart={() => {
                    onResizeStart();
                    start.current = getSize();
                  }}
                  onResize={(dx) => onResize(start.current + (!vertical && rtl ? -dx : dx))}
                  onResizeEnd={onResizeEnd}
                  onNudge={(dx) => onNudge(!vertical && rtl ? -dx : dx)}
                />
              </View>
            ) : null}
          </AnimatedView>
          {track.floating && panel.floating ? (
            <SafeAreaInsetsContext.Provider value={windowInsets}>
              <PanelFloatingSurface
                panel={panel}
                open={floatingOpen}
                onClosed={completeFloating}
                testID={testID}
              >
                <SafeAreaInsetsContext.Provider value={{ ...windowInsets, top: 0 }}>
                  <AppShellPanelContext.Provider value={floatingValue}>
                    <ColorScope colorPreset={scopeColorPreset} seed={scopeSeed} asChild>
                      <View style={FILL}>
                        {panel.errorBoundary ? (
                          <PanelErrorBoundary
                            {...(panel.errorBoundary === true ? {} : panel.errorBoundary)}
                          >
                            {body}
                          </PanelErrorBoundary>
                        ) : (
                          body
                        )}
                      </View>
                    </ColorScope>
                  </AppShellPanelContext.Provider>
                </SafeAreaInsetsContext.Provider>
              </PanelFloatingSurface>
            </SafeAreaInsetsContext.Provider>
          ) : null}
        </PanelSessionProvider>
      );
    };
    if (panel.group)
      return renderPanel(
        <PanelDocumentRestorationContext.Provider value={documentRestorationOwner && active}>
          <NestedPanelGroup
            layout={panel.group}
            groupActions={
              <>
                {reorderHandle}
                {panel.headerActions}
              </>
            }
            shellWidth={shellWidth}
            gap={gap}
            underBottomBar={underBar}
            testID={testID ? `${testID}-group` : undefined}
          />
        </PanelDocumentRestorationContext.Provider>,
      );
    // Navigation and restoration belong to the persistent descriptor, above
    // the inline/portal presentation boundary. Closing or docking a surface
    // does not recreate its history or scroll store.
    return (
      <PanelScrollScope id={panel.id} active={active}>
        {panel.navigation ? (
          // A panel with navigation of its own is a stack of screens of its own:
          // its reselect answers for its screens, not the main one's.
          <ScreenReselectScope>
            <PanelNavigation
              id={panel.id}
              active={active}
              options={{
                ...panel.navigation,
                render: (entry, navigation) =>
                  renderPanel(
                    renderScreen(panel.navigation!.render(entry, navigation)),
                    navigation,
                  ),
              }}
            />
          </ScreenReselectScope>
        ) : (
          renderPanel(renderScreen(panel.content))
        )}
      </PanelScrollScope>
    );
  }
  function NestedPanelGroup({
    layout: declared,
    shellWidth,
    gap,
    testID,
    groupActions,
    underBottomBar,
  }: PanelLayoutViewProps & {
    groupActions?: React.ReactNode;
    /** The panel holding this group reaches under the shell's bottom bar. */
    underBottomBar: boolean;
  }) {
    const region = useAppShellRegion();
    const parentScope = useContext(PanelCssContext);
    const inheritedResponsiveScope = useContext(PanelResponsiveScopeContext);
    const scope = panelCssScope(useId());
    const groupRef = useRef<ComponentRef<typeof NativeView>>(null);
    const reducedMotion = usePrefersReducedMotion();
    const wantsDocument =
      Platform.OS === 'web' &&
      region?.flow === 'document' &&
      declared.singlePanelFlow === 'document' &&
      declared.mode !== 'flow' &&
      declared.mode !== 'deck' &&
      eligiblePanels(declared, shellWidth).length === 1;
    const [documentReady, setDocumentReady] = useState(wantsDocument);
    const document = wantsDocument && documentReady;
    // Keep the same bounded owner while the outgoing track closes and the
    // survivor expands, including ancestor width changes when leaving Deck.
    // Transfer to document scrolling only when those actual CSS transitions
    // finish: no timeout or JavaScript geometry calculation.
    useLayoutEffect(() => {
      if (!wantsDocument) {
        setDocumentReady(false);
        return;
      }
      if (documentReady) return;
      const node = groupRef.current as unknown as HTMLElement | null;
      const ancestors = new Set<HTMLElement>();
      for (let ancestor = node?.parentElement; ancestor; ancestor = ancestor.parentElement) {
        if (
          ancestor.dataset.bloomPanelOwner ||
          ancestor.dataset.bloomReadingEnvelope ||
          ancestor.dataset.bloomShellFrame
        )
          ancestors.add(ancestor);
      }
      let cancelled = false;
      const finishWhenSettled = () => {
        if (cancelled) return;
        const owners = node?.querySelectorAll<HTMLElement>(`[data-bloom-panel-owner="${scope}"]`);
        const animations = reducedMotion
          ? []
          : panelGeometryTransitions([...(owners ?? []), ...ancestors]);
        if (!animations.length) {
          setDocumentReady(true);
          return;
        }
        // A resize can replace an in-flight transition without changing the
        // requested owner. Recheck its replacement before committing the handoff.
        void Promise.allSettled(animations.map((animation) => animation.finished)).then(
          finishWhenSettled,
        );
      };
      finishWhenSettled();
      return () => {
        cancelled = true;
      };
    }, [wantsDocument, documentReady, reducedMotion, scope]);
    const firstInline = eligiblePanels(declared, shellWidth)[0]?.id;
    const layout = {
      ...declared,
      panels: groupActions
        ? declared.panels.map((panel) =>
            panel.id === firstInline
              ? {
                  ...panel,
                  headerActions: (
                    <>
                      {groupActions}
                      {panel.headerActions}
                    </>
                  ),
                }
              : panel,
          )
        : declared.panels,
      flow: document ? ('document' as const) : (declared.flow ?? ('bounded' as const)),
      horizontalScroll: 'contained' as const,
      gap:
        declared.gap ??
        (declared.appearance === 'joined' || declared.appearance === 'plain'
          ? 1
          : (region?.gutter ?? gap)),
    };
    const nestedRegion = useMemo(
      () =>
        region
          ? {
              ...region,
              flow: document ? ('document' as const) : ('bounded' as const),
              bottomReserve: document ? region.bottomReserve : 0,
              underBottomBar: !document && underBottomBar,
            }
          : null,
      [region, document, underBottomBar],
    );
    return (
      <View
        ref={groupRef}
        {...(parentScope ? { dataSet: { bloomLayout: scope } } : {})}
        style={[
          GROUP_BOX,
          !document && region?.flow === 'document'
            ? {
                height: webViewportHeightMinus(
                  region.viewportInset.top + region.viewportInset.bottom,
                ),
                flexGrow: 0,
                flexShrink: 0,
              }
            : undefined,
        ]}
      >
        <PanelCssContext.Provider value={parentScope ? scope : null}>
          <PanelResponsiveScopeContext.Provider value={inheritedResponsiveScope ?? parentScope}>
            <AppShellRegionContext.Provider value={nestedRegion}>
              <BottomEdgeProvider inherit={document || underBottomBar}>
                <ContentPanelNestingContext.Provider value={false}>
                  <PanelLayoutView
                    layout={layout}
                    shellWidth={shellWidth}
                    gap={gap}
                    testID={testID}
                  />
                </ContentPanelNestingContext.Provider>
              </BottomEdgeProvider>
            </AppShellRegionContext.Provider>
          </PanelResponsiveScopeContext.Provider>
        </PanelCssContext.Provider>
      </View>
    );
  }
  function PanelLayoutTracks({
    layout: declared,
    surfaceOwned = false,
    viewportOwned = false,
    shellWidth,
    eligibilityFromGroup = false,
    fillWidth = false,
    gap,
    testID,
  }: PanelLayoutViewProps & { surfaceOwned?: boolean; viewportOwned?: boolean }) {
    const layoutReady = useShellLayoutReady();
    const [ownSpans, setOwnSpans] = useState<Readonly<Record<string, number>>>({});
    const spans = declared.spans ?? ownSpans;
    const layout = useMemo(() => applyPanelSpans(declared, spans), [declared, spans]);
    const region = useAppShellRegion();
    const restoration = useOptionalScrollRestorationContext();
    const canRestoreDocument = useContext(PanelDocumentRestorationContext);
    const ancestorHost = useContext(ScreenHostContext);
    const parentScreen = useContext(ScreenContext);
    // The context, never `useSafeAreaInsets()`, which throws outside a provider: an app at
    // whose root `AppShell` is mounted need not have one (`useShellInsets`), and has no insets.
    const safeArea = useContext(SafeAreaInsetsContext) ?? NO_SAFE_AREA_INSETS;
    const windowInsets = useContext(WindowSafeAreaInsetsContext) ?? safeArea;
    const cssScope = useContext(PanelCssContext);
    const responsiveScope = useContext(PanelResponsiveScopeContext);
    const rootRef = useRef<ComponentRef<typeof NativeView>>(null);
    const reorderScrollRef = useRef<unknown>(null);
    const reorderScrollOffset = useRef({ x: 0, y: 0 });
    const nativeReorderScroll = useMemo<PanelReorderScroll>(
      () => ({
        measure: () =>
          new Promise((resolve) => {
            const node = reorderScrollRef.current as ComponentRef<typeof NativeView> | null;
            if (!node?.measureInWindow) {
              resolve(null);
              return;
            }
            node.measureInWindow((x, y, width, height) => resolve({ x, y, width, height }));
          }),
        offset: () => reorderScrollOffset.current,
        scrollBy: (delta) => {
          const offset = reorderScrollOffset.current;
          (
            reorderScrollRef.current as {
              scrollTo?: (options: { x: number; y: number; animated: boolean }) => void;
            } | null
          )?.scrollTo?.({ x: offset.x + delta.x, y: offset.y + delta.y, animated: false });
        },
      }),
      [],
    );
    const [cssState, setCssState] = useState<{
      vertical: boolean;
      tracks: PanelFlexTrack[];
      measured: boolean;
    }>({
      vertical: false,
      measured: false,
      tracks: layout.panels.map((panel) => ({
        ...CSS_TRACK,
        id: panel.id,
        visible: !!cssScope && panel.visible !== false,
      })),
    });
    const bottomEdge = useBottomEdgeInset();
    const vertical = cssScope
      ? cssState.vertical
      : resolvePanelAxis(layout, shellWidth) === 'vertical';
    const [ownWidths, setOwnWidths] = useState<Readonly<Record<string, number>>>({});
    const [ownHeights, setOwnHeights] = useState<Readonly<Record<string, number>>>({});
    const dimensions = vertical ? (layout.heights ?? ownHeights) : (layout.widths ?? ownWidths);
    const joined = layout.appearance === 'joined' || layout.appearance === 'plain';
    const actualGap = layout.gap ?? (joined ? 1 : gap);
    const document =
      layout.flow === 'document' &&
      layout.mode !== 'deck' &&
      layout.mode !== 'flow' &&
      Platform.OS === 'web';
    const deck = layout.mode === 'deck' || layout.mode === 'flow';
    const documentHorizontal =
      !!cssScope &&
      deck &&
      layout.mode !== 'flow' &&
      !vertical &&
      layout.horizontalScroll !== 'contained';
    const reducedMotion = usePrefersReducedMotion();
    // The group's own size matters only at thresholds: the room below which a
    // split shows its active track alone (its minimum, in every range of the
    // shell's width), and, for a group deciding eligibility itself, the
    // layout's breakpoints. Yoga divides the room; React hears of the group's
    // size only when it crosses one of these (`useMeasuredSizeClass`).
    const shellRanges = panelLayoutWidthThresholds(layout);
    const minima = shellRanges.map((lower) => panelLayoutMinimum(layout, lower, actualGap));
    const heightReserve = document ? 0 : bottomEdge;
    const roomThresholds = minima;
    const group = useMeasuredSizeClass(
      vertical
        ? eligibilityFromGroup
          ? shellRanges
          : []
        : [...roomThresholds, ...(eligibilityFromGroup ? shellRanges : [])],
      vertical ? roomThresholds.map((threshold) => threshold + heightReserve) : [],
    );
    const room = vertical ? Math.max(0, group.height - heightReserve) : group.width;
    const eligibilityWidth = eligibilityFromGroup ? group.width : shellWidth;
    // A render a resize brought (a threshold crossed) lays out at once; one the
    // layout brought (a panel shown) moves. Keyed by the group's exact measured
    // size, which a layout change never changes (its classes can: their
    // thresholds follow the layout).
    const measuredSize = group.read();
    const resized = useRoomChanged(
      `${measuredSize?.width}|${measuredSize?.height}|${shellWidth}|${vertical ? 'v' : 'h'}|${layoutReady ? 1 : 0}`,
    );
    const tracks: PanelFlexTrack[] = cssScope
      ? cssState.tracks
      : resolvePanelFlex(
          {
            ...layout,
            flow: document ? 'document' : 'bounded',
            // No viewport exists on the server. Render one readable, fluid
            // panel, then let the measured compositor take over after hydration.
            ...(!layoutReady
              ? { mode: 'split' as const, collapseBelow: Number.MAX_SAFE_INTEGER }
              : {}),
          },
          room,
          eligibilityWidth,
          actualGap,
          dimensions,
        );
    usePanelReveal({
      rootRef,
      request: layout.revealPanel,
      enabled: documentHorizontal,
      scope: cssScope,
      panels: layout.panels,
      tracks,
      reducedMotion,
    });
    const cssRules = cssScope
      ? panelLayoutCss(
          cssScope,
          layout,
          actualGap,
          layout.widths ?? ownWidths,
          layout.heights ?? ownHeights,
          fillWidth,
          responsiveScope ?? cssScope,
          !fillWidth && !eligibilityFromGroup && responsiveScope === null,
        )
      : '';
    const visibilityReady = cssScope ? cssState.measured : layoutReady;
    useLayoutEffect(() => {
      if (!cssScope || !rootRef.current || typeof getComputedStyle !== 'function') return;
      const root = rootRef.current as unknown as HTMLElement;
      const read = () => {
        const row = root.querySelector<HTMLElement>(`[data-bloom-panel-row="${cssScope}"]`);
        if (!row) return;
        const axis = getComputedStyle(row).getPropertyValue('--bloom-panel-axis').trim();
        const next = layout.panels.map((panel, index) => {
          const node = root.querySelector<HTMLElement>(
            `[data-bloom-panel-owner="${cssScope}"][data-bloom-panel-index="${index}"]`,
          );
          const style = node ? getComputedStyle(node) : null;
          return {
            ...CSS_TRACK,
            id: panel.id,
            visible: style?.getPropertyValue('--bloom-panel-visible').trim() === '1',
            floating: style?.getPropertyValue('--bloom-panel-floating').trim() === '1',
          };
        });
        // Commit the first CSS geometry while transitions are disabled. Merely
        // reading custom properties does not establish used dimensions: enabling
        // motion then can animate SSR/hidden zero widths into the workspace.
        // Resolve layout before enabling later interactions, all before paint.
        if (!root.hasAttribute('data-bloom-panel-ready')) {
          root.getBoundingClientRect();
          root.setAttribute('data-bloom-panel-ready', 'true');
        }
        setCssState((previous) =>
          previous.measured &&
          previous.vertical === (axis === 'vertical') &&
          JSON.stringify(previous.tracks) === JSON.stringify(next)
            ? previous
            : { vertical: axis === 'vertical', tracks: next, measured: true },
        );
      };
      read();
      const observer =
        typeof ResizeObserver === 'undefined'
          ? null
          : new ResizeObserver(() => {
              if (!root.hasAttribute('data-bloom-panel-resizing')) read();
            });
      observer?.observe(root);
      const shell = root.closest(`[data-bloom-layout="${responsiveScope ?? cssScope}"]`);
      if (shell) observer?.observe(shell);
      return () => observer?.disconnect();
    }, [cssScope, responsiveScope, cssRules, layout.panels]);
    const visible = tracks.filter((track) => track.visible);
    // Selection can survive Deck exit on a secondary column. Only actual
    // inline order (already resolved for expansion/compact mode) owns the page.
    const primaryId = visible[0]?.id;
    const primaryPanel = layout.panels.find((panel) => panel.id === primaryId);
    const ownsDocumentRestoration =
      canRestoreDocument &&
      ancestorHost.active !== false &&
      parentScreen?.active !== false &&
      primaryPanel !== undefined &&
      !primaryPanel.group;
    const handedWindowChrome = useWindowChrome();
    const platformWindow = usePlatformWindow();
    // A web page deck scrolls the document from the shell's own start edge (the
    // frame gives up its start inset), so its first panel is at the window's
    // edge and keeps the whole room.
    const deckRoom =
      handedWindowChrome != null && documentHorizontal && platformWindow != null
        ? platformWindow.metrics.room.leading
        : null;
    const groupWindowChrome = useMemo<WindowChrome | null>(
      () => (deckRoom == null ? handedWindowChrome : { leading: deckRoom }),
      [deckRoom, handedWindowChrome],
    );
    const windowChrome = panelWindowChrome(
      groupWindowChrome,
      layout.panels.map((_, index) => tracks[index] ?? { visible: false }),
      vertical,
    );
    const visibleKey = visible.map((track) => track.id).join('\n');
    // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by the visible ids
    const visibleIds = useMemo(() => (visibleKey ? visibleKey.split('\n') : []), [visibleKey]);
    const dropRtl = useIsRtl();
    const drop = usePanelDropCoordinator(layout.drop, visibleIds, dropRtl, reducedMotion);
    const commitResize = (pair: Readonly<Record<string, number>>) => {
      const ids = Object.keys(pair);
      const resized = ids.map((id) => layout.panels.find((candidate) => candidate.id === id));
      // Two flexible split tracks keep a proportion, not pixels: commit weights.
      if (
        !deck &&
        ids.length === 2 &&
        resized.every(
          (candidate) =>
            candidate !== undefined && isFlexiblePanel(candidate, vertical, dimensions),
        )
      ) {
        const [first, second] = resized as [AppShellPanelDefinition, AppShellPanelDefinition];
        const axis = vertical ? 'vertical' : 'horizontal';
        const weights = splitPairSpans(
          panelForAxis(first, axis),
          panelForAxis(second, axis),
          pair[first.id]!,
          pair[second.id]!,
          Platform.OS !== 'web',
        );
        const nextSpans = { ...spans, ...weights };
        if (declared.spans === undefined) setOwnSpans(nextSpans);
        declared.onSpansChange?.(nextSpans);
        for (const changed of [first, second]) {
          if (vertical) changed.onHeightChange?.(pair[changed.id]!);
          else changed.onWidthChange?.(pair[changed.id]!);
        }
        return;
      }
      const updated = { ...dimensions, ...pair };
      if (vertical) {
        if (layout.heights === undefined) setOwnHeights(updated);
        layout.onHeightsChange?.(updated);
      } else {
        if (layout.widths === undefined) setOwnWidths(updated);
        layout.onWidthsChange?.(updated);
      }
      Object.entries(pair).forEach(([id, value]) => {
        const changed = layout.panels.find((candidate) => candidate.id === id);
        if (vertical) changed?.onHeightChange?.(value);
        else changed?.onWidthChange?.(value);
      });
    };
    const resize = usePanelResize({
      layout,
      tracks,
      vertical,
      document,
      scope: cssScope,
      rootRef,
      onCommit: commitResize,
    });
    const reorder = usePanelReorder({
      layout,
      tracks,
      vertical,
      documentHorizontal,
      scope: cssScope,
      rootRef,
      nativeScroll: nativeReorderScroll,
    });
    const readViewportOffset = () => {
      if (Platform.OS !== 'web') return reorderScrollOffset.current;
      if (documentHorizontal) return { x: globalThis.window.scrollX, y: globalThis.window.scrollY };
      const node = reorderScrollRef.current as HTMLElement | null;
      return { x: node?.scrollLeft ?? 0, y: node?.scrollTop ?? 0 };
    };
    const measureViewport = async () => {
      if (Platform.OS !== 'web') return nativeReorderScroll.measure();
      if (documentHorizontal)
        return {
          x: 0,
          y: 0,
          width: globalThis.window.innerWidth,
          height: globalThis.window.innerHeight,
        };
      const rect = (reorderScrollRef.current as HTMLElement | null)?.getBoundingClientRect();
      return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : null;
    };
    const scrollViewport = ({ x = 0, y = 0 }: { x?: number; y?: number }) => {
      if (Platform.OS !== 'web') {
        nativeReorderScroll.scrollBy({ x, y });
        return;
      }
      const node = documentHorizontal
        ? globalThis.window
        : (reorderScrollRef.current as HTMLElement | null);
      node?.scrollBy({ left: x, top: y, behavior: 'instant' });
    };
    useImperativeHandle(layout.viewportRef, () => ({
      getOffset: readViewportOffset,
      measure: measureViewport,
      scrollBy: scrollViewport,
      reveal: (id) => {
        if (!layout.panels.some((panel, index) => panel.id === id && tracks[index]?.visible))
          return;
        void Promise.all([reorder.measure(id), measureViewport()]).then(([panel, viewport]) => {
          if (!panel || !viewport) return;
          const delta = vertical
            ? panel.y < viewport.y
              ? panel.y - viewport.y
              : Math.max(0, panel.y + panel.height - viewport.y - viewport.height)
            : panel.x < viewport.x
              ? panel.x - viewport.x
              : Math.max(0, panel.x + panel.width - viewport.x - viewport.width);
          scrollViewport(vertical ? { y: delta } : { x: delta });
        });
      },
    }));
    const onViewportScroll = useRef(layout.onViewportScroll);
    onViewportScroll.current = layout.onViewportScroll;
    const hasViewportScrollObserver = !!layout.onViewportScroll;
    useEffect(() => {
      if (Platform.OS !== 'web' || !hasViewportScrollObserver) return;
      const node = documentHorizontal
        ? globalThis.window
        : (reorderScrollRef.current as HTMLElement | null);
      const report = () => onViewportScroll.current?.(readViewportOffset());
      node?.addEventListener('scroll', report, { passive: true });
      return () => node?.removeEventListener('scroll', report);
    }, [documentHorizontal, hasViewportScrollObserver]);
    const trackById = new Map(tracks.map((track) => [track.id, track]));
    const row = (
      <View
        {...(cssScope ? { dataSet: { bloomPanelRow: cssScope } } : {})}
        style={[
          ROW_BOX,
          vertical ? ROW_VERTICAL : ROW_HORIZONTAL,
          document || (deck && vertical) ? ROW_NATURAL : ROW_SHARED,
        ]}
      >
        {layout.panels.map((panel, index) => (
          <PanelHost
            key={panel.id}
            panel={panel}
            registerReorder={reorder.register}
            transition={layout.transition}
            resizeHandle={layout.resizeHandle}
            reorderHandle={
              reorder.canReorder(panel.id) ? (
                <PanelReorderHandle
                  scope={cssScope}
                  id={panel.id}
                  label={panel.reorderLabel ?? panel.id}
                  onMove={(delta) => reorder.move(panel.id, delta)}
                  onStart={reorder.start}
                  onUpdate={reorder.update}
                  pointer={reorder.pointer}
                  onFinish={reorder.finish}
                  testID={`${panel.testID ?? (testID ? `${testID}-${panel.id}` : panel.id)}-reorder`}
                />
              ) : undefined
            }
            cssScope={cssScope}
            cssFraming={!eligibilityFromGroup}
            visibilityReady={visibilityReady && trackById.has(panel.id)}
            index={index}
            getSize={() => resize.size(panel.id)}
            vertical={vertical}
            shellWidth={shellWidth}
            safeAreaTop={
              (parentScreen?.topInset ?? 0) > 0 || (vertical && visible[0]?.id !== panel.id)
                ? 0
                : safeArea.top
            }
            naturalHeight={
              vertical &&
              (document || layout.mode === 'flow') &&
              panel.height === undefined &&
              dimensions[panel.id] === undefined
            }
            track={trackById.get(panel.id) ?? { ...CSS_TRACK, id: panel.id, visible: false }}
            alone={visible.length === 1}
            document={document}
            documentRestorationOwner={canRestoreDocument && panel.id === primaryId}
            joined={joined}
            gap={actualGap}
            hasNext={visible[visible.length - 1]?.id !== panel.id}
            windowChrome={windowChrome[index] ?? null}
            resized={resized}
            onResizeStart={() => resize.start(panel)}
            onResize={(value) => resize.resize(panel, value)}
            onResizeEnd={resize.end}
            onNudge={(delta) => resize.nudge(panel, delta)}
            registerResizePreview={(preview) => resize.register(panel.id, preview)}
            testID={panel.testID ?? (testID ? `${testID}-${panel.id}` : undefined)}
          />
        ))}
      </View>
    );
    const content = (
      <Viewport
        horizontal={!vertical}
        scrollRef={reorderScrollRef}
        onScroll={(event) => {
          reorderScrollOffset.current = event.nativeEvent.contentOffset;
          layout.onViewportScroll?.(event.nativeEvent.contentOffset);
        }}
        enabled={deck && !documentHorizontal}
        document={document}
        bottomInset={
          vertical && visible.length > 1 && !document && region?.underBottomBar
            ? bottomEdge
            : undefined
        }
        testID={testID ? `${testID}-scroll` : undefined}
      >
        {row}
      </Viewport>
    );
    return (
      <WindowSafeAreaInsetsContext.Provider value={windowInsets}>
        <PanelDropProvider value={drop}>
          <PanelOrderBoundary ids={layout.panels.map((panel) => panel.id)} rootRef={rootRef}>
            <ServerStyleSheet id={cssScope ?? ''} css={cssRules} />
            <View
              ref={rootRef}
              {...(cssScope
                ? {
                    dataSet: {
                      bloomPanelGroup: cssScope,
                      bloomPanelOrdering: reorder.ordering ? 'true' : undefined,
                    },
                  }
                : {})}
              testID={testID}
              onLayout={cssScope ? undefined : group.onLayout}
              style={[
                {
                  minWidth: 0,
                  alignSelf: 'stretch',
                  // Horizontal document panels reserve inside their own surface.
                  // A bounded group reserves the bottom bar, or — when the app keeps
                  // the bar over its content — fills under it and what scrolls clears
                  // it (`useBottomEdgeInset`, the panel scroller, the vertical deck).
                  paddingBottom: document
                    ? vertical && visible.length > 1
                      ? (region?.bottomReserve ?? 0)
                      : 0
                    : region?.underBottomBar
                      ? 0
                      : bottomEdge,
                  ...(cssScope
                    ? {
                        containerType: document ? 'inline-size' : 'size',
                        containerName: `${cssScope}-group`,
                      }
                    : {}),
                } as WebCssStyle,
                document ? DOCUMENT_FILL : FILL,
                !document && !viewportOwned && region?.flow === 'document'
                  ? {
                      height: webViewportHeightMinus(
                        region.viewportInset.top + region.viewportInset.bottom,
                      ),
                      flexGrow: 0,
                      flexShrink: 0,
                    }
                  : null,
              ]}
            >
              {Platform.OS === 'web' && restoration && !ancestorHost.restoresDocument ? (
                <DocumentRestoration enabled={document && ownsDocumentRestoration} />
              ) : null}
              <ContentPanel
                appearance={
                  !joined || surfaceOwned || layout.appearance === 'plain' ? 'plain' : undefined
                }
                framed={
                  !joined || surfaceOwned || layout.presentation === 'continuous'
                    ? false
                    : cssScope && !eligibilityFromGroup
                      ? true
                      : (region?.framed ?? true)
                }
                fill={!document}
                scrollable={false}
                overlaySizing={document ? 'viewport' : 'panel'}
                overlayInset={document ? region?.viewportInset : undefined}
                surfaceStyle={
                  groupWindowChrome && platformWindow
                    ? [FILL, windowEdgeTopCorners(platformWindow.metrics)]
                    : FILL
                }
                contentStyle={FILL}
              >
                {/* The compositor owns this transparent group boundary and
                      its leaf surfaces; they never paint two frames together. */}
                <ContentPanelNestingContext.Provider value={false}>
                  {content}
                </ContentPanelNestingContext.Provider>
              </ContentPanel>
              {layout.onPanelOrderChange ? (
                <Text
                  accessibilityLiveRegion="polite"
                  aria-live="polite"
                  style={{
                    position: 'absolute',
                    width: 1,
                    height: 1,
                    overflow: 'hidden',
                    opacity: 0,
                  }}
                >
                  {reorder.announcement}
                </Text>
              ) : null}
              {documentHorizontal ? (
                <ScrollBar target="document" horizontal offset={bottomEdge} />
              ) : null}
              {documentHorizontal && layout.trailingAction ? (
                <View
                  {...{ dataSet: { bloomDeckTrailing: cssScope ?? undefined } }}
                  testID={testID ? `${testID}-trailing-action` : undefined}
                >
                  {layout.trailingAction}
                </View>
              ) : null}
            </View>
          </PanelOrderBoundary>
        </PanelDropProvider>
      </WindowSafeAreaInsetsContext.Provider>
    );
  }
  function PanelLayoutView(props: PanelLayoutViewProps) {
    const region = useAppShellRegion();
    const cssScope = useContext(PanelCssContext);
    const handedWindowChrome = useWindowChrome();
    const platformWindow = usePlatformWindow();
    if (props.layout.retain)
      return <RetainedPanelLayout layout={props.layout} gap={props.gap} testID={props.testID} />;
    if (props.layout.header === undefined) return <PanelLayoutTracks {...props} />;
    const document =
      props.layout.flow === 'document' &&
      props.layout.mode !== 'deck' &&
      props.layout.mode !== 'flow' &&
      Platform.OS === 'web';
    const joined = props.layout.appearance === 'joined' || props.layout.appearance === 'plain';
    const workspace = (
      <Screen
        scroll="none"
        documentScroll={document}
        header={props.layout.header}
        testID={props.testID ? `${props.testID}-workspace` : undefined}
      >
        <ContentPanelNestingContext.Provider value={false}>
          <PanelLayoutTracks {...props} surfaceOwned={joined} viewportOwned />
        </ContentPanelNestingContext.Provider>
      </Screen>
    );
    return (
      <ContentPanel
        appearance={!joined || props.layout.appearance === 'plain' ? 'plain' : undefined}
        framed={
          !joined || props.layout.presentation === 'continuous'
            ? false
            : cssScope && !props.eligibilityFromGroup
              ? true
              : (region?.framed ?? true)
        }
        fill={!document}
        scrollable={false}
        overlaySizing={document ? 'viewport' : 'panel'}
        overlayInset={document ? region?.viewportInset : undefined}
        surfaceStyle={[
          FILL,
          handedWindowChrome && platformWindow
            ? windowEdgeTopCorners(platformWindow.metrics)
            : null,
          !document && region?.flow === 'document'
            ? {
                height: webViewportHeightMinus(
                  region.viewportInset.top + region.viewportInset.bottom,
                ),
                flexGrow: 0,
                flexShrink: 0,
              }
            : null,
        ]}
        contentStyle={FILL}
      >
        {workspace}
      </ContentPanel>
    );
  }
  return PanelLayoutView;
}
