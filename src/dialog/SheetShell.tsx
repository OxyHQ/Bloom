import { splitOverlayStyle } from '../styles/overlay-edge';
import { surfaceStyle } from '../shapes/surface-style';
import { SURFACE_SHAPES } from '../design-tokens/shapes';
/**
 * Internal bottom-sheet shell shared by `Menu`, `Select` and `ContextMenu`.
 *
 * Not exported from the public `@oxy.so/bloom` surface — these three
 * components historically used the low-level `Dialog.Outer / Inner /
 * Handle` primitives, which are gone in 0.5.0. This shell captures the
 * shared shape (BottomSheet + drag handle + close-on-tap context) in a
 * single place so the three internal call sites stay symmetrical.
 *
 * Consumers needing the same behaviour for app code should use the public
 * `BottomSheet` primitive directly.
 */
import React, {
  type ComponentRef,
  useCallback,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { BottomSheet, type BottomSheetRef } from '../bottom-sheet';
import { useAccessibilityFocus } from '../hooks/use-accessibility-focus';
import { usePlatformKeyboard } from '../platform-surface/context';
import { Z_INDEX } from '../styles/z-index';
import { useColorTokens } from '../theme/color-tokens';
import { useTheme } from '../theme/use-theme';
import { CenteredCard } from './CenteredCard';
import { Context } from './context';
import { useDesktopPresentationSession } from './use-presentation-session';
import type { DialogControlProps } from './types';
import { useCommonMessages } from '../locale/common-messages';

export interface SheetShellProps {
  material?: 'surface' | 'flat';
  control: DialogControlProps;
  label?: string;
  header?: React.ReactNode;
  onClose?: () => void;
  /** Style overrides applied to the inner padded content container. */
  contentStyle?: StyleProp<ViewStyle>;
  contentTestID?: string;
  /**
   * The content belongs under the trigger that opened it (a menu, a menu bar's
   * menu, a popover, a hover card). A centred card would detach it from that
   * trigger, so on a desktop window it keeps the sheet; Bloom has no in-window
   * anchored panel on native (the platform's popup is `popup-surface`).
   */
  anchored?: boolean;
  children?: React.ReactNode;
}

/**
 * Bottom-sheet shell with an embedded drag handle. Exposes the bloom
 * dialog `close()` context to descendants — `MenuItem`, `SelectItem`
 * etc. rely on it to dismiss the sheet after selection.
 */
export function SheetShell({
  material = 'surface',
  control,
  label,
  header,
  onClose,
  contentStyle,
  contentTestID,
  anchored = false,
  children,
}: SheetShellProps) {
  const theme = useTheme();
  const ref = useRef<BottomSheetRef>(null);
  const closeCallbacks = useRef<(() => void)[]>([]);
  // Whether the sheet is on screen. Tracked here rather than read off the
  // imperative control because the control has no readable state — and this is
  // the ONE place all five sheet-presenting families pass through, so wiring the
  // screen-reader focus move here is what gets it right for every one of them
  // instead of four times.
  const [presented, setPresented] = useState(false);
  // A platform that gives Bloom the window's keys (OxyOS) moves its keyboard,
  // and its screen reader with it, onto the sheet's first control as the sheet
  // comes (a picker's chosen option): a focus moved here after the settle,
  // later, would take the reader back off that control onto the sheet itself,
  // and the option would never be said. There the platform's move is the one.
  const platformKeys = usePlatformKeyboard() !== null;
  const bodyRef = useAccessibilityFocus<ComponentRef<typeof View>>(presented && !platformKeys);
  // A desktop window presents a picker (Select) as the web presents a dialog:
  // a centred card, with no drag handle, Escape closing it. Anchored content
  // keeps the sheet.
  const desktopSession = useDesktopPresentationSession(false);
  const { hold: holdDesktop, release: releaseDesktop } = desktopSession;
  const desktop = !anchored && desktopSession.desktop;

  const callQueuedCallbacks = useCallback(() => {
    const queued = closeCallbacks.current;
    closeCallbacks.current = [];
    for (const cb of queued) {
      try {
        cb();
      } catch (e) {
        if (typeof console !== 'undefined' && console.error) {
          console.error('SheetShell close callback error:', e);
        }
      }
    }
  }, []);

  const open = useCallback(() => {
    holdDesktop();
    setPresented(true);
    ref.current?.present();
  }, [holdDesktop]);

  const close = useCallback<DialogControlProps['close']>((cb) => {
    if (typeof cb === 'function') {
      closeCallbacks.current.push(cb);
    }
    ref.current?.dismiss();
  }, []);

  const handleDismiss = useCallback(() => {
    setPresented(false);
    releaseDesktop();
    callQueuedCallbacks();
    onClose?.();
  }, [callQueuedCallbacks, onClose, releaseDesktop]);

  useImperativeHandle(control.ref, () => ({ open, close }), [open, close]);

  const context = useMemo(() => ({ close, isWithinDialog: true }), [close]);

  const panel = useMemo(() => splitOverlayStyle(contentStyle), [contentStyle]);
  const sheetStyle = useMemo(
    () => ({
      maxWidth: 500,
      backgroundColor: 'transparent',
      ...surfaceStyle(SURFACE_SHAPES.panel),
      ...panel.edge,
    }),
    [panel.edge],
  );

  const content = (
    <Context.Provider value={context}>
      {desktop ? null : <SheetHandle onPress={() => close()} />}
      {header}
      <View
        // Deliberately NOT `accessible`: collapsing the body into one
        // accessibility element would make its rows unreachable, and the
        // focus move below would land on the group instead of the first row.
        ref={bodyRef}
        // The platform's own dismiss gesture — a two-finger Z scrub under
        // VoiceOver, a back gesture under TalkBack. Without it a screen-reader
        // user has to find the drag handle to leave a sheet, and the handle is
        // a 4dp pill. Android's hardware back is already covered: every Bloom
        // sheet is an RN `<Modal>`, whose `onRequestClose` it fires.
        onAccessibilityEscape={() => close()}
        accessibilityLabel={label}
        testID={contentTestID}
        style={[
          styles.body,
          { backgroundColor: 'transparent' },
          panel.edge ? panel.body : contentStyle,
        ]}
      >
        {children}
      </View>
    </Context.Provider>
  );

  if (desktop) {
    return (
      <CenteredCard
        material={material}
        backgroundFill={String(panel.body?.backgroundColor ?? theme.colors.background)}
        style={panel.edge}
        ref={ref}
        onDismiss={handleDismiss}
        accessibilityLabel={label}
      >
        {content}
      </CenteredCard>
    );
  }

  return (
    <BottomSheet
      material={material}
      // Always the panel's tint: the sheet style clears the host's own
      // background, and the sheet would otherwise take that `transparent` as
      // its material's fill and paint no panel at all.
      backgroundFill={String(panel.body?.backgroundColor ?? theme.colors.background)}
      ref={ref}
      onDismiss={handleDismiss}
      enablePanDownToClose
      detached
      backdropOpacity={0.7}
      style={sheetStyle}
      // `SheetShell` draws its own PRESSABLE handle below (tap to dismiss);
      // `BottomSheet`'s built-in one is decorative and defaults to on, so
      // leaving it enabled painted two pills 2dp apart in every Bloom sheet
      // menu, select, popover and context menu.
      showHandle={false}
    >
      {content}
    </BottomSheet>
  );
}

function SheetHandle({ onPress }: { onPress: () => void }) {
  const tokens = useColorTokens();
  const common = useCommonMessages();
  return (
    <View style={styles.handleContainer}>
      <Pressable
        onPress={onPress}
        accessibilityLabel={common.dismiss}
        accessibilityHint={common.tapToClose}
        hitSlop={{ top: 10, bottom: 10, left: 40, right: 40 }}
      >
        <View style={[styles.handleBar, { backgroundColor: tokens.foreground }]} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  handleContainer: {
    position: 'absolute',
    width: '100%',
    alignItems: 'center',
    zIndex: Z_INDEX.floating,
    height: 20,
  },
  handleBar: {
    top: 8,
    width: 35,
    height: 5,
    borderRadius: 3,
    alignSelf: 'center',
    opacity: 0.5,
  },
  body: {
    paddingTop: 20,
    paddingHorizontal: 20,
    paddingBottom: 20,
  },
});
