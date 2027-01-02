import { IS_WEB } from '../styles/platform';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import {
  WindowSafeAreaInsetsContext,
  SafeAreaConsumedContext,
  NO_CONSUMED_SAFE_AREA,
} from '../layout/safe-area-ownership';
import { Portal } from '../portal';
import { HeaderActions } from '../page-header/HeaderActions';
import {
  useDesktopPresentationSession,
  usePresentationSession,
  type DialogPresentationLifecycle,
} from './use-presentation-session';
import { useDialogFooter } from './DialogFooter';
import { CenteredCard } from './CenteredCard';
import { BloomColorScope } from '../theme/color-scope/ColorScope';
import {
  DialogFrameContent,
  frameHeader,
  DialogFrameProvider,
  useDialogFrameScrollReset,
} from './DialogFrameContent';
import { useSurfaceTransition } from '../motion/use-surface-transition';
import { MOTION } from '../motion/tokens';
import { MOTION_RECIPES } from '../motion/recipes';
import { surfaceStyle } from '../shapes/surface-style';
import { SURFACE_SHAPES } from '../design-tokens/shapes';
import { SurfacePaint } from '../surface/SurfacePaint';
import { hasOverlayBorder, splitOverlayStyle } from '../styles/overlay-edge';
import { resolveSurfaceMaterial } from '../surface/resolve-surface-material';
import type React from 'react';
import {
  useCallback,
  useContext,
  useEffect,
  useId,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useDescribedByHint } from '../hooks/use-described-by-hint';
import { useWindowSizeWhile } from '../hooks/use-width-class';
import Animated, {
  type AnimatedStyle,
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { BottomSheet, type BottomSheetRef } from '../bottom-sheet';
import type { DismissAttemptReason } from '../bottom-sheet/types';
import { ScrollArea } from '../layout/ScrollArea';
import { SurfacePageBackEnabled } from '../overlay/context';
import { SurfaceBackPage } from '../overlay/SurfaceBackPage';
import { SurfaceBackGesture } from '../overlay/SurfaceBackGesture';
import { Backdrop, OverlayRoot } from '../overlay';
import { useTheme } from '../theme/use-theme';
import { useIsRtl } from '../hooks/use-is-rtl';
import { SurfaceLevelProvider } from '../styles/surface-levels';
import { Context, RetainedFullscreenExit } from './context';
import { DESKTOP_ALERT_WIDTH, DialogBody, hasChildren } from './DialogContent';
import { useDesktopPlatform } from '../platform-surface/use-desktop-platform';
import { DialogBottomSheet } from './DialogBottomSheet';
import {
  type DialogHeaderController,
  DialogHeaderProvider,
  DialogLargeTitle,
  DialogNavBarSpacer,
  DialogNavHeader,
  useDialogHeaderController,
} from './DialogHeader';
import { DialogMorphContent, useDialogMorph } from './DialogMorph';
import { useDismissAttempt } from './dismiss-attempt';
import {
  ANIMATION_DURATION,
  DEFAULT_CENTER_MAX_WIDTH,
  DEFAULT_DIALOG_CONTENT_PADDING,
  DEFAULT_SIDE_WIDTH,
  DIALOG_SHEET_BACKDROP_TESTID,
  resolveSideSheetWidth,
  physicalDialogSide,
  type DialogSidePlacement,
} from './placement';
import type { DialogControlProps, DialogInset, DialogProps } from './types';
import { useMessages } from '../locale/messages';
import { DIALOG_MESSAGES } from './messages';

/**
 * The panel node carries the caller's `style`, the surface chrome AND the
 * enter/exit transform, so all three are ONE element type — built once at
 * module scope, because a type constructed during render remounts the subtree on
 * every render. See `button/Button.tsx` for the full rule.
 */
const AnimatedView = Animated.createAnimatedComponent(View);

/**
 * Native variant of `<Dialog>`.
 *
 * Open/close is driven by EITHER the imperative `control` (legacy) OR the
 * controlled `open` prop. When `open` is provided it wins.
 *
 * `placement` selects the surface:
 *
 *   - `'center'` (default) — on a desktop window (`useDesktopPresentation`:
 *     macOS, Windows, or any window from the `md` breakpoint) the web's
 *     centred card (`CenteredCard`); otherwise bloom's `BottomSheet` in
 *     `detached` mode, a floating, content-hugging card.
 *   - `'bottom'` — bloom's flush `BottomSheet`, a full-width sheet with a drag
 *     handle.
 *   - `'left'` / `'right'` — an anchored side-sheet/drawer driven by
 *     reanimated. Exit animations are safe on native.
 *
 * The component accepts three rendering modes simultaneously:
 *
 *   1. Declarative — `title`, `description`, `actions`.
 *   2. Custom children — caller passes JSX, bloom renders the chrome.
 *   3. Pure children — no `title`/`description`/`actions`.
 */
export function Dialog({ placement, frame, children, header, onDismissed, ...props }: DialogProps) {
  const session = usePresentationSession(props.presentation === 'fullscreen' ? 'end' : placement, {
    open: props.open,
    startOpen: props.startOpen,
    onDismissed,
  });
  const rest = {
    ...props,
    startOpen: session.startOpen,
    onPresentationOpen: session.onPresentationOpen,
    onPresentationClosed: session.onPresentationClosed,
    header: frameHeader(header, frame),
    children: <DialogFrameContent frame={frame}>{children}</DialogFrameContent>,
  };
  const resolvedPlacement = session.placement;

  // `bottom` routes to the shared cross-platform `BottomSheet` surface — one
  // code path with drag-to-dismiss on web and native. `center` (default) and
  // the side-sheets keep their existing native lifecycle below. Each branch is
  // its own component so the dispatcher resolves the presentation session,
  // keeping the rules-of-hooks contract intact across a closed-session placement
  // change.
  if (resolvedPlacement === 'bottom') {
    return (
      <DialogFrameProvider
        frameKey={frame?.key}
        colorPreset={frame?.colorPreset}
        typography={frame?.typography}
        ColorScope={BloomColorScope}
      >
        <DialogBottomSheet {...rest} BackPage={SurfaceBackPage} />
      </DialogFrameProvider>
    );
  }
  return (
    <DialogFrameProvider
      frameKey={frame?.key}
      colorPreset={frame?.colorPreset}
      typography={frame?.typography}
      ColorScope={BloomColorScope}
    >
      <CenteredOrSideDialog
        {...rest}
        placement={rest.presentation === 'custom' ? 'end' : resolvedPlacement}
      />
    </DialogFrameProvider>
  );
}

/**
 * Native `center` and `left`/`right` placements. `center` is the centred card
 * on a desktop window and bloom's `BottomSheet` in `detached` mode (a floating,
 * content-hugging card) on a phone; the side placements
 * use a reanimated drawer. These share one open/close lifecycle. The `bottom`
 * placement is handled separately by `DialogBottomSheet`.
 */
function CenteredOrSideDialog({
  material: surfaceMaterial = 'surface',
  backdrop,
  transition,
  control,
  open: controlledOpen,
  startOpen,
  onPresentationOpen,
  onPresentationClosed,
  presentation = 'default',
  exitDuration,
  onClose,
  testID,
  title,
  description,
  icon,
  actions,
  header,
  scrollable,
  morph,
  placement,
  width = DEFAULT_SIDE_WIDTH,
  minSideGutter,
  maxWidth: maxWidthProp,
  maxHeightRatio,
  inset,
  dismissOnBackdrop = true,
  dismissOnBack = dismissOnBackdrop,
  contentPadding = DEFAULT_DIALOG_CONTENT_PADDING,
  style,
  panelStyle,
  containerStyle,
  label,
  children,
  footer,
  footerBehavior,
}: Omit<DialogProps, 'placement'> &
  DialogPresentationLifecycle & { placement: 'center' | DialogSidePlacement }) {
  const isControlled = controlledOpen !== undefined;
  const isSide = placement !== 'center';
  const headerController = useDialogHeaderController();
  const scrollableResolved = scrollable ?? true;
  // A desktop window (macOS, Windows, or any window from the `md` breakpoint)
  // presents the centred placement as the web does: a centred card, not a card
  // floating up from the bottom edge — which on a wide window also sat at the
  // bottom-LEFT, Yoga ignoring the auto margins that centre it on the web.
  const desktopPlatform = useDesktopPlatform();
  const desktopSession = useDesktopPresentationSession(!!(controlledOpen ?? startOpen));
  const desktop = !isSide && desktopSession.desktop;
  // A desktop platform's alert (declarative chrome and nothing of its own) is
  // narrow, as a desktop's alerts are; a caller's `maxWidth` still wins.
  const desktopAlert =
    desktopPlatform &&
    actions !== undefined &&
    actions.length > 0 &&
    !header &&
    !hasChildren(children);
  const maxWidth = maxWidthProp ?? (desktopAlert ? DESKTOP_ALERT_WIDTH : DEFAULT_CENTER_MAX_WIDTH);

  // Size morphing across an in-place content swap. The detached centered card
  // is content-hugging, so animating its height reshapes it about its own
  // centre; the side placements are anchored top-to-bottom at a fixed width and
  // have no size to morph, so they never pin (`measurable: false`). The card's
  // own `maxHeight` (inside `BottomSheet`) does the exact capping — the viewport
  // is just the bound the reshape may not exceed.
  const fixedFooter = useDialogFooter(footer);
  const morphState = useDialogMorph({
    footerHeight: fixedFooter.height,
    enabled: morph !== false && !isSide,
    measurable: scrollableResolved && !isSide,
    maxWidth: desktop ? maxWidth : undefined,
  });

  // Imperative open state for the side placement. The centred BottomSheet owns
  // its own visibility (its ref and its `open` seed below) and reads this only
  // for the context's `isClosing`.
  const [sideOpen, setSideOpen] = useState(() => controlledOpen ?? startOpen ?? false);

  const theme = useTheme();
  const ref = useRef<BottomSheetRef>(null);
  useDialogFrameScrollReset(scrollableResolved && !isSide, () => {
    ref.current?.scrollTo(0, false);
    headerController.scrollY.value = 0;
  });
  const closeCallbacks = useRef<(() => void)[]>([]);
  const titleId = useId();
  const descriptionId = useId();
  // React Native drops `aria-describedby`: the description is the panel's hint.
  const descriptionHint = useDescribedByHint({
    describedBy: description ? descriptionId : undefined,
    name: label ?? title,
  });

  // Read the latest controlled flag / `onClose` inside stable callbacks
  // without re-binding them (the context + imperative handle depend on `close`
  // staying referentially stable).
  const isControlledRef = useRef(isControlled);
  isControlledRef.current = isControlled;
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const controlledOpenRef = useRef(controlledOpen);
  controlledOpenRef.current = controlledOpen;

  // Drain queued close callbacks atomically — capturing the list and
  // resetting it before invocation ensures a callback that synchronously
  // re-opens the dialog (and queues fresh callbacks) does not see the old
  // ones replayed against the new session.
  const callQueuedCallbacks = useCallback(() => {
    const queued = closeCallbacks.current;
    closeCallbacks.current = [];
    for (const cb of queued) {
      try {
        cb();
      } catch (e) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('Dialog close callback error:', e);
        }
      }
    }
  }, []);

  const holdDesktop = desktopSession.hold;
  const releaseDesktop = desktopSession.release;

  const open = useCallback(() => {
    onPresentationOpen?.();
    holdDesktop();
    setSideOpen(true);
    ref.current?.present();
  }, [onPresentationOpen, holdDesktop]);

  // A dismissal request (backdrop, pan-to-close, action button). In controlled
  // mode it asks the host to close via `onClose` (the host flips `open`); in
  // imperative mode it dismisses the surface directly. The optional callback
  // runs once the dialog has finished closing.
  const close = useCallback<DialogControlProps['close']>((cb) => {
    if (typeof cb === 'function') {
      closeCallbacks.current.push(cb);
    }
    if (isControlledRef.current) {
      onCloseRef.current?.();
      return;
    }
    setSideOpen(false);
    ref.current?.dismiss();
  }, []);

  // Fired when the underlying surface has finished closing. Drains queued
  // callbacks, then fires `onClose` in imperative mode. In controlled mode a
  // close the HOST made (it flipped `open` to false, usually after `close()`
  // asked it to) was already requested through `onClose`, so firing it again
  // would double-call it — but a close the centred card made on its own (the
  // backdrop, a swipe, Android Back: `BottomSheet` dismisses itself) arrives
  // with `open` still true, and the host has to hear about it or its state says
  // open over a closed dialog. The same rule as `DialogBottomSheet`. The side
  // drawer routes its own dismissals through `close()`, so it never gets here
  // with `open` true.
  const handleDismiss = useCallback(() => {
    onPresentationClosed?.();
    releaseDesktop();
    callQueuedCallbacks();
    if (!isControlledRef.current || controlledOpenRef.current) onCloseRef.current?.();
  }, [callQueuedCallbacks, onPresentationClosed, releaseDesktop]);

  // In controlled mode, mirror the `open` prop onto the underlying surface so
  // both modes share one lifecycle. The BottomSheet path presents/dismisses by
  // ref; the side path flips `sideOpen`.
  useEffect(() => {
    if (!isControlled) return;
    if (controlledOpen) {
      holdDesktop();
      setSideOpen(true);
      ref.current?.present();
    } else {
      setSideOpen(false);
      ref.current?.dismiss();
    }
  }, [isControlled, controlledOpen, holdDesktop]);

  useImperativeHandle(control?.ref, () => ({ open, close }), [open, close]);

  const context = useMemo(
    () => ({ close, isWithinDialog: true, isClosing: !sideOpen }),
    [close, sideOpen],
  );

  // Backdrop, Android Back and drag-down on the centred card are USER
  // dismissals: returning `false` vetoes them before the close starts, which is
  // how `dismissOnBackdrop={false}` (and `dismissOnBack` for Back and Escape)
  // maps onto the sheet. The bottom placement does the same
  // (`DialogBottomSheet`); without it the centred card closed on a backdrop tap
  // or a swipe whatever the prop said. `close()` and the header's close button
  // dismiss by ref, which the veto does not see. Back first takes the header's
  // back when it shows one.
  const { onDismissAttempt, previewBackDismissal, backStep } = useDismissAttempt(
    dismissOnBackdrop,
    dismissOnBack,
    header,
    headerController,
  );

  const centered = useMemo(() => splitOverlayStyle([style, panelStyle]), [style, panelStyle]);
  // The array composes the plain surface styles with the morph's reanimated
  // animated style (`morphState.panelStyle` from `useAnimatedStyle`), so the
  // element type must admit an animated style, not just a plain `ViewStyle`.
  // It flows to `<BottomSheet style>`, which applies it to its outer Animated.View.
  const cardStyle = useMemo<StyleProp<AnimatedStyle<ViewStyle>>>(
    () => [{ backgroundColor: 'transparent' }, centered.edge, morphState.panelStyle],
    [centered.edge, morphState.panelStyle],
  );

  const sheetStyle = useMemo<StyleProp<AnimatedStyle<ViewStyle>>>(
    () => [
      {
        maxWidth: 500,
        backgroundColor: 'transparent',
        // All four corners rounded — bloom's BottomSheet defaults to top-only
        // radius in flush mode, but we use `detached` so the whole card is
        // floating and rounded uniformly.
        ...surfaceStyle(SURFACE_SHAPES.dialog),
      },
      centered.edge,
      // Drives the card's `height` only while a morph is in flight; at rest it
      // resolves to `height: 'auto'` — the card's normal content sizing.
      morphState.panelStyle,
    ],
    [centered.edge, morphState.panelStyle],
  );

  const bodyNode = (
    <DialogBody
      titleId={titleId}
      descriptionId={descriptionId}
      title={title}
      description={description}
      icon={icon}
      actions={actions}
    >
      {children}
    </DialogBody>
  );

  // Nav-header mode: the Dialog OWNS a sticky gradient nav bar + a large
  // collapsing title over its own scroll content. The large title + screen body
  // scroll under the bar, feeding the shared collapse controller. `contentPadding`
  // is dropped (the large title + screens own their padding).
  const page = header ? (
    <SurfaceBackPage
      {...backStep}
      style={
        !scrollableResolved || (isSide && presentation !== 'fullscreen')
          ? { flex: 1, minHeight: 0 }
          : undefined
      }
    >
      {bodyNode}
    </SurfaceBackPage>
  ) : (
    bodyNode
  );
  const headerBody = header ? (
    <>
      {scrollableResolved ? (
        <DialogLargeTitle controller={headerController} header={header} />
      ) : (
        <DialogNavBarSpacer controller={headerController} header={header} />
      )}
      <DialogHeaderProvider controller={headerController}>{page}</DialogHeaderProvider>
    </>
  ) : null;

  if (isSide) {
    return (
      <Context.Provider value={context}>
        <SideSheet
          footer={fixedFooter.node}
          backdrop={backdrop}
          transition={transition}
          material={surfaceMaterial}
          presentation={presentation}
          exitDuration={exitDuration}
          scrollable={scrollableResolved}
          open={sideOpen}
          onDismiss={handleDismiss}
          side={placement}
          minSideGutter={minSideGutter}
          width={width}
          inset={inset}
          dismissOnBackdrop={dismissOnBackdrop}
          onDismissAttempt={onDismissAttempt}
          previewBackDismissal={previewBackDismissal}
          contentPadding={contentPadding}
          testID={testID}
          label={label}
          title={title}
          description={description}
          titleId={titleId}
          descriptionId={descriptionId}
          header={header}
          headerController={headerController}
          onHeaderDismiss={close}
          panelStyle={panelStyle}
          containerStyle={containerStyle}
          style={style}
        >
          {page}
        </SideSheet>
      </Context.Provider>
    );
  }

  const content = (
    <Context.Provider value={context}>
      <View
        testID={testID}
        // Announced as a dialog by its label, else its title, as VoiceOver and TalkBack say a
        // modal pane: without a role the panel was a nameless group the title then repeated.
        role={label || title ? 'dialog' : undefined}
        // A dialog keeps its children: flattened, its node would be an empty leaf beside them.
        collapsable={false}
        accessibilityLabel={label ?? title}
        aria-labelledby={title ? titleId : undefined}
        aria-describedby={description ? descriptionId : undefined}
        accessibilityHint={descriptionHint}
        style={[
          // Detached BottomSheet already adds `marginBottom: insets.bottom + 16`
          // to the sheet container — the floating card sits ABOVE the
          // system gesture bar, so we don't add `insets.bottom` here.
          // Nav-header mode: the large title + screens own their padding.
          header ? null : { padding: contentPadding },
          { backgroundColor: 'transparent' },
          scrollableResolved ? null : { flex: 1, minHeight: 0 },
          centered.body,
        ]}
      >
        {/* The morph layer is its own node INSIDE the container: it has to
              measure the incoming frame. */}
        <DialogMorphContent
          morph={morphState}
          style={scrollableResolved ? undefined : { flex: 1, minHeight: 0 }}
        >
          {header ? headerBody : bodyNode}
        </DialogMorphContent>
      </View>
    </Context.Provider>
  );

  if (desktop) {
    return (
      <CenteredCard
        footer={fixedFooter.node}
        backdrop={backdrop}
        transition={transition}
        material={surfaceMaterial}
        backgroundFill={String(centered.body?.backgroundColor ?? theme.colors.background)}
        ref={ref}
        open={isControlled ? controlledOpen : startOpen}
        onDismiss={handleDismiss}
        onDismissAttempt={onDismissAttempt}
        previewBackDismissal={previewBackDismissal}
        maxWidth={maxWidth}
        maxHeightRatio={maxHeightRatio}
        scrollable={scrollableResolved}
        scrollY={header ? headerController.scrollY : undefined}
        headerOverlay={
          header ? (
            <DialogNavHeader
              Actions={HeaderActions}
              controller={headerController}
              header={header}
              onDismiss={close}
              collapse={scrollableResolved}
            />
          ) : undefined
        }
        onLayout={morphState.onPanelLayout}
        style={cardStyle}
      >
        {content}
      </CenteredCard>
    );
  }

  return (
    <BottomSheet
      footerBehavior={footerBehavior}
      footer={fixedFooter.node}
      backdrop={backdrop}
      transition={transition}
      material={surfaceMaterial}
      // Always the panel's tint: `sheetStyle` clears the host's own background,
      // and the sheet would otherwise take that `transparent` as its material's
      // fill and paint no panel at all.
      backgroundFill={String(centered.body?.backgroundColor ?? theme.colors.background)}
      ref={ref}
      // Seed the sheet's open state, as the bottom placement does: `BottomSheet`
      // reads its first visibility from `open` alone, so without it an
      // uncontrolled `startOpen` card (including the branch a responsive
      // placement mounts when it crosses into `center`) never appeared.
      open={isControlled ? controlledOpen : startOpen}
      onDismiss={handleDismiss}
      onDismissAttempt={onDismissAttempt}
      previewBackDismissal={previewBackDismissal}
      enablePanDownToClose
      detached
      // Nav-header mode hides the drag handle (the nav bar sits at the very top)
      // and coordinates the body pan with the scroll so content scrolls.
      showHandle={!header}
      scrollable={scrollableResolved}
      manualActivation={!!header && scrollableResolved}
      scrollY={header ? headerController.scrollY : undefined}
      headerOverlay={
        header ? (
          <DialogNavHeader
            Actions={HeaderActions}
            controller={headerController}
            header={header}
            onDismiss={close}
            collapse={scrollableResolved}
          />
        ) : undefined
      }
      // Stronger dim when a Dialog is stacked over another sheet so the
      // underlying sheet's handle/content doesn't bleed through.
      backdropOpacity={0.7}
      // Measures the floating card — the size a morph starts from.
      onLayout={morphState.onPanelLayout}
      style={sheetStyle}
    >
      {content}
    </BottomSheet>
  );
}

/**
 * Reanimated side-sheet/drawer for the `left`/`right` placements (native).
 *
 * A shared `progress` value times 0 -> 1 on open and 1 -> 0 on close, mapped to
 * the panel translateX and the backdrop opacity. The node stays mounted through
 * the close timing and unmounts from the animation completion callback. Native
 * exit animations are safe (the web `removeChild` crash does not apply).
 */
function SideSheet({
  material: surfaceMaterial = 'surface',
  backdrop,
  transition,
  scrollable,
  presentation,
  exitDuration,
  open,
  onDismiss,
  side,
  width,
  minSideGutter,
  inset,
  dismissOnBackdrop,
  onDismissAttempt,
  previewBackDismissal,
  contentPadding,
  testID,
  label,
  title,
  description,
  titleId,
  descriptionId,
  header,
  headerController,
  onHeaderDismiss,
  panelStyle,
  containerStyle,
  style,
  children,
  footer,
}: {
  material?: DialogProps['material'];
  backdrop?: DialogProps['backdrop'];
  transition?: DialogProps['transition'];
  scrollable: boolean;
  presentation?: DialogProps['presentation'];
  exitDuration?: number;
  open: boolean;
  onDismiss: () => void;
  side: DialogSidePlacement;
  width: number;
  minSideGutter?: number;
  inset?: DialogInset;
  dismissOnBackdrop: boolean;
  previewBackDismissal: boolean;
  onDismissAttempt: (reason: DismissAttemptReason) => boolean;
  contentPadding: number;
  testID?: string;
  label?: string;
  title?: string;
  description?: string;
  titleId: string;
  descriptionId: string;
  header?: DialogProps['header'];
  headerController: DialogHeaderController;
  onHeaderDismiss: () => void;
  panelStyle?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const motion = useSurfaceTransition(transition);
  const dialogMessages = useMessages(DIALOG_MESSAGES).messages;
  const savedWindowInsets = useContext(WindowSafeAreaInsetsContext);
  const triggerInsets = useContext(SafeAreaInsetsContext);
  const windowInsets = savedWindowInsets ?? triggerInsets ?? NO_CONSUMED_SAFE_AREA;
  const theme = useTheme();
  // React Native drops `aria-describedby`: the description is the panel's hint.
  const descriptionHint = useDescribedByHint({
    describedBy: description ? descriptionId : undefined,
    name: label ?? title,
  });
  const [mounted, setMounted] = useState(open);
  // The window only while the sheet is up: a closed one re-renders nothing as
  // the window resizes.
  const { width: viewportWidth } = useWindowSizeWhile(open || mounted);
  const progress = useSharedValue(open ? 1 : 0);
  const customScale = useSharedValue(1);

  const fullscreen = presentation === 'fullscreen';
  const retainingExit = useContext(RetainedFullscreenExit) && fullscreen;
  // When an open fullscreen panel unmounts with its presenter, the new
  // inline view can still be acquiring a native surface. Retain only the
  // outgoing pixels. An ordinary close already drives its own progress.
  const fullscreenExit = useMemo(() => {
    if (Platform.OS !== 'android' || !fullscreen || !open || motion.duration === 0) return;
    const timing =
      motion.duration === undefined
        ? { duration: MOTION.dismiss.duration }
        : { duration: motion.duration, easing: motion.easing };
    return () => {
      'worklet';
      // FadeOut defaults to fully opaque. Continue from the live preview
      // instead of flashing the released picture back to full brightness.
      return {
        initialValues: { opacity: progress.value },
        animations: { opacity: withTiming(0, timing) },
      };
    };
  }, [fullscreen, open, motion.duration, motion.easing, progress]);
  const insetTop = fullscreen ? 0 : (inset?.top ?? 0);
  const insetBottom = fullscreen ? 0 : (inset?.bottom ?? 0);
  const insetLeft = fullscreen ? 0 : (inset?.left ?? 0);
  const insetRight = fullscreen ? 0 : (inset?.right ?? 0);
  // `start`/`end` resolve to the physical edge they land on for everything a
  // layout engine does not mirror: the slide sign, and which `inset` applies.
  const rtl = useIsRtl();
  const edge = physicalDialogSide(side, rtl);
  // The POSITION of a logical placement is a logical key, resolved by Yoga
  // against `I18nManager` — a physical `left`/`right` here would be swapped by
  // React Native's default `swapLeftAndRightInRTL` and land on the wrong edge.
  const anchorKey =
    side === 'start' ? 'insetInlineStart' : side === 'end' ? 'insetInlineEnd' : side;
  const anchorInset = edge === 'left' ? insetLeft : insetRight;
  const oppositeInset = edge === 'left' ? insetRight : insetLeft;

  const sideWidth = useMemo(() => {
    return fullscreen
      ? viewportWidth
      : resolveSideSheetWidth(viewportWidth, width, anchorInset, oppositeInset, minSideGutter);
  }, [fullscreen, viewportWidth, anchorInset, oppositeInset, width, minSideGutter]);

  // Travel distance for the hidden state: the panel's measured width, with the
  // geometry target as the pre-measurement fallback.
  const travel = useSharedValue(sideWidth);
  useEffect(() => {
    travel.value = sideWidth;
  }, [sideWidth, travel]);

  const finishClose = useCallback(() => {
    setMounted(false);
    onDismiss();
  }, [onDismiss]);

  useEffect(() => {
    cancelAnimation(progress);
    // A controlled close can retain the picture while its viewport rotates.
    // Hold the release position until handoff, or resume on a real reopen.
    if (retainingExit) return;
    const timing = {
      ...MOTION_RECIPES[open ? 'present' : 'dismiss'],
      duration:
        presentation === 'custom' ? (exitDuration ?? 0) : (motion.duration ?? ANIMATION_DURATION),
      easing: transition ? motion.easing : Easing.out(Easing.cubic),
    };
    if (open) {
      setMounted(true);
      customScale.value = 1;
      progress.value = withTiming(1, timing);
      return;
    }
    if (!mounted) return;
    progress.value = withTiming(0, timing, (finished) => {
      if (finished) runOnJS(finishClose)();
    });
  }, [
    open,
    retainingExit,
    mounted,
    progress,
    customScale,
    finishClose,
    presentation,
    exitDuration,
    motion.duration,
    motion.easing,
    !!transition,
  ]);

  const handleBackdropPress = useCallback(() => {
    if (onDismissAttempt('backdrop')) onHeaderDismiss();
  }, [onDismissAttempt, onHeaderDismiss]);
  const handleBackRequest = useCallback(() => {
    if (!onDismissAttempt('back')) return false;
    onHeaderDismiss();
    return true;
  }, [onDismissAttempt, onHeaderDismiss]);

  const hiddenSign = edge === 'left' ? -1 : 1;
  const panelAnimatedStyle = useAnimatedStyle(
    () => {
      const hidden = 1 - progress.value;
      return {
        opacity: presentation === 'custom' ? 1 : progress.value,
        transform: [
          { translateX: presentation === 'custom' ? 0 : hidden * travel.value * hiddenSign },
          { scale: presentation === 'custom' ? customScale.value : 1 },
        ],
      };
    },
    IS_WEB ? [hiddenSign, progress, travel, presentation, customScale] : undefined,
  );

  const measurePanel = useCallback(
    (e: { nativeEvent: { layout: { width: number } } }) => {
      const measured = e.nativeEvent.layout.width;
      if (measured > 0) travel.value = measured;
    },
    [travel],
  );

  const panelGeometry = useMemo<ViewStyle>(
    () => ({
      top: insetTop,
      bottom: insetBottom,
      [anchorKey]: anchorInset,
      // Let Yoga follow the overlay during rotation. JS can still hold the
      // portrait width on the first landscape frame (and vice versa).
      width: fullscreen ? '100%' : sideWidth,
      ...(fullscreen ? { borderRadius: 0 } : surfaceStyle(SURFACE_SHAPES.dialog)),
    }),
    [insetTop, insetBottom, anchorKey, anchorInset, sideWidth, fullscreen],
  );

  const customPanel = StyleSheet.flatten([panelStyle, style]);
  const panelRadius = customPanel?.borderRadius ?? (fullscreen ? 0 : SURFACE_SHAPES.dialog.radius);
  const material = resolveSurfaceMaterial({
    fill: String(customPanel?.backgroundColor ?? theme.colors.background),
    parentFill: theme.colors.background,
    level: 0,
    paint: surfaceMaterial !== 'flat',
  });
  const { paintFill, publishedFill: surfaceFill } = material;
  if (!mounted) return null;

  // Paint to the edge. Only inset the panel's contents, including its
  // absolutely positioned header and fixed footer. A flush body without
  // Dialog chrome (e.g. the fullscreen player) manages its own safe area.
  const ownsSafeArea =
    presentation !== 'custom' && (header != null || (!fullscreen && contentPadding > 0));
  // At the far edge, both the gutter and any spare width already clear
  // the cutout. Explicit offsets can also clear part or all of an inset.
  const farGap = Math.max(0, viewportWidth - sideWidth - anchorInset);
  const left = Math.max(0, windowInsets.left - (edge === 'left' ? anchorInset : farGap));
  const right = Math.max(0, windowInsets.right - (edge === 'right' ? anchorInset : farGap));
  const safePadding = ownsSafeArea
    ? {
        paddingTop: Math.max(0, windowInsets.top - insetTop),
        paddingBottom: Math.max(0, windowInsets.bottom - insetBottom),
        paddingInlineStart: rtl ? right : left,
        paddingInlineEnd: rtl ? left : right,
      }
    : undefined;

  // The drawer uses the PAGE token as its tint and nominal surface for its
  // content: anything inside it that has to be opaque in "the colour I am on"
  // gets the drawer's, not that of whatever surface it was opened from. The
  // sheet path is covered by `BottomSheetBase`, which publishes the same way.
  const surfaceChildren =
    fullscreen && scrollable ? (
      <ScrollArea style={{ flex: 1, minHeight: 0 }}>{children}</ScrollArea>
    ) : (
      <>{children}</>
    );

  return (
    // `OverlayRoot` takes this drawer's place in the open-order overlay stack.
    // It mounts here, past the `mounted` guard, so the rank tracks OPENING.
    // `onRequestClose`: the drawer is not an RN `Modal`, so Android back would
    // otherwise pass straight to the screen behind it. A drawer that refuses
    // backdrop dismissal still swallows the press, and stays open.
    <Portal>
      <SafeAreaInsetsContext.Provider value={windowInsets}>
        <OverlayRoot
          style={[sideStyles.root, containerStyle]}
          onRequestClose={handleBackRequest}
          modal
        >
          <SurfaceBackGesture
            kind={presentation === 'custom' ? 'custom' : 'side'}
            open={open && !retainingExit}
            enabled={previewBackDismissal && motion.duration !== 0}
            onRequestClose={handleBackRequest}
            position={presentation === 'custom' ? customScale : progress}
          />
          <Backdrop
            {...backdrop}
            testID={testID ? `${testID}-backdrop` : DIALOG_SHEET_BACKDROP_TESTID}
            accessibilityLabel={
              label ? dialogMessages.dismissNamed(label) : dialogMessages.dismissDialog
            }
            onPress={handleBackdropPress}
            disabled={!dismissOnBackdrop}
            progress={progress}
            dimOpacity={presentation === 'custom' ? 0 : backdrop?.dimOpacity}
            blurIntensity={presentation === 'custom' ? 0 : backdrop?.blurIntensity}
            style={sideStyles.backdrop}
          />

          <AnimatedView
            exiting={fullscreenExit}
            accessibilityViewIsModal
            role={label || title ? 'dialog' : undefined}
            // A dialog keeps its children: flattened, its node would be an empty leaf beside them.
            collapsable={false}
            accessibilityLabel={label ?? title}
            aria-labelledby={title ? titleId : undefined}
            aria-describedby={description ? descriptionId : undefined}
            accessibilityHint={descriptionHint}
            testID={testID}
            onLayout={measurePanel}
            style={[
              presentation === 'custom' ? { position: 'absolute' } : sideStyles.panel,
              { backgroundColor: 'transparent', pointerEvents: 'auto', ...material.vars },
              panelGeometry,
              safePadding,
              panelAnimatedStyle,
              panelStyle,
              style,
              { backgroundColor: surfaceMaterial === 'flat' ? paintFill : 'transparent' },
            ]}
          >
            {presentation !== 'custom' && surfaceMaterial !== 'flat' && (
              <SurfacePaint
                floating
                rim={!fullscreen && !hasOverlayBorder(customPanel)}
                fill={paintFill}
                shape={{ curve: SURFACE_SHAPES.dialog.curve }}
                radius={panelRadius}
              />
            )}
            <SafeAreaConsumedContext.Provider
              value={ownsSafeArea ? windowInsets : NO_CONSUMED_SAFE_AREA}
            >
              <SurfaceLevelProvider level={material.level} fill={surfaceFill}>
                {header ? (
                  // Nav-header mode on a side drawer: a static titled bar (the drawer body
                  // has no Dialog scroll offset to drive a collapse) over content inset
                  // below the bar.
                  <View
                    style={{ flex: 1, minHeight: 0, borderRadius: panelRadius, overflow: 'hidden' }}
                  >
                    <DialogNavHeader
                      Actions={HeaderActions}
                      controller={headerController}
                      header={header}
                      onDismiss={onHeaderDismiss}
                      collapse={false}
                    />
                    <DialogNavBarSpacer controller={headerController} header={header} />
                    <SurfacePageBackEnabled.Provider
                      value={open && !retainingExit && motion.duration !== 0}
                    >
                      <DialogHeaderProvider controller={headerController}>
                        {surfaceChildren}
                      </DialogHeaderProvider>
                    </SurfacePageBackEnabled.Provider>
                  </View>
                ) : (
                  <View
                    style={{
                      padding: contentPadding,
                      flex: presentation === 'custom' || fullscreen || !scrollable ? 1 : undefined,
                      minHeight: 0,
                      borderRadius: panelRadius,
                      overflow: presentation === 'custom' ? 'visible' : 'hidden',
                    }}
                  >
                    {surfaceChildren}
                  </View>
                )}
                {footer != null && <View style={{ flexShrink: 0 }}>{footer}</View>}
              </SurfaceLevelProvider>
            </SafeAreaConsumedContext.Provider>
          </AnimatedView>
        </OverlayRoot>
      </SafeAreaInsetsContext.Provider>
    </Portal>
  );
}

const sideStyles = StyleSheet.create({
  // No `zIndex` here: the drawer's depth relative to other surfaces is the
  // overlay stack's decision, applied by `OverlayRoot` (see
  // `src/overlay/stack.ts`).
  root: {
    ...StyleSheet.absoluteFill,
  },
  backdrop: {
    ...StyleSheet.absoluteFill,
  },
  panel: {
    position: 'absolute',
  },
});
