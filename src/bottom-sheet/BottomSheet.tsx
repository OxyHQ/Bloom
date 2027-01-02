import type React from 'react';
import { forwardRef, useCallback } from 'react';
import { Keyboard, Modal, Platform, StyleSheet } from 'react-native';

import { BlurWindow } from '../blur/blur-target';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { getNativeLens } from '../floating/lens/native-lens';
import { SurfaceBackGesture } from '../overlay/SurfaceBackGesture';
import { OverlayRoot } from '../overlay';
import { Portal } from '../portal';
import { usePortalProviderPresent } from '../portal/Portal';
import type { SharedValue } from 'react-native-reanimated';
import { BottomSheetBase } from './BottomSheetBase';
import type { BottomSheetProps, BottomSheetRef, BottomSheetShellProps } from './types';

// Keyboard handling — only on native platforms. On web, keyboard events are
// handled by the browser (and the web build resolves to `index.web.tsx`, which
// never imports this module). `react-native-keyboard-controller` is an OPTIONAL
// dependency, loaded below through the shape Metro collects as an optional
// dependency: a `require()` of a STRING LITERAL as a direct statement of a `try`
// block — the real module when it is installed, `null` in the dependency map
// when it is not, so the failure lands in the `catch` and everything no-ops.
// The specifier used to be bound to a local `const` first, which also worked
// (Metro evaluates the constant); the literal is simply the form the rule can be
// checked as. See `connection-status/netinfo.ts` for the full rule, including
// the specifier shape that does NOT work.
const noopKeyboardHandler = (
  _handlers: Record<string, (e: { height: number }) => void>,
  _deps: unknown[],
) => {};
let useKeyboardHandler: (
  handlers: Record<string, (e: { height: number }) => void>,
  deps: unknown[],
) => void = noopKeyboardHandler;

if (Platform.OS !== 'web' && typeof require !== 'undefined') {
  try {
    const keyboardController = require('react-native-keyboard-controller');
    useKeyboardHandler = keyboardController.useKeyboardHandler ?? noopKeyboardHandler;
  } catch {
    // react-native-keyboard-controller not available — keep the no-op handler.
  }
}

/**
 * Registers the sheet's keyboard-height tracker, writing the live keyboard
 * height into the shared value that drives the sheet's translate/height styles.
 * Renders nothing.
 *
 * It reads the APP's one `<KeyboardProvider>`, and the sheet deliberately does
 * not mount a second one inside its `<Modal>`:
 *
 *  - React context crosses a `<Modal>` like any other element, so this hook
 *    finds the app-root provider from inside the sheet.
 *  - The native events cross too: when a `<Modal>` shows, the root provider's
 *    `ModalAttachedWatcher` (keyboard-controller ≥ 1.13, Android) attaches a
 *    keyboard callback to the dialog's window and propagates it to the ROOT
 *    provider's view, which is where this handler is registered.
 *  - A second provider breaks the app until it restarts. Every provider's
 *    watcher answers the same `topShow`: each SUSPENDS its own main-window
 *    callback and then calls `dialog.setOnDismissListener` to un-suspend it —
 *    and a dialog keeps only the LAST listener. So on dismiss one provider
 *    resumes and the others stay suspended for good: after the first sheet, the
 *    app's `KeyboardAvoidingView`s never saw the keyboard again (Alia #608,
 *    Android 16, keyboard-controller 1.21.9 and unchanged in 1.22.5).
 *
 * No app-root provider means keyboard-controller works nowhere in that app; the
 * hook then no-ops (and warns in development) like every other consumer.
 */
function SheetKeyboardSync({ keyboardHeight }: { keyboardHeight: SharedValue<number> }) {
  useKeyboardHandler(
    {
      onMove: (e) => {
        'worklet';
        keyboardHeight.value = e.height;
      },
      onEnd: (e) => {
        'worklet';
        keyboardHeight.value = e.height;
      },
    },
    [],
  );
  return null;
}

/**
 * The native shell where there is no lens: RN's `<Modal>` (its own native root window) + the sheet's
 * keyboard tracker + a `<GestureHandlerRootView>` (the app-root GHRV does not
 * cross the Modal's native-window boundary, so pan gestures need their own root
 * here). No `<KeyboardProvider>`: see `SheetKeyboardSync`.
 */
function ModalShell({ visible, onRequestClose, keyboardHeight, children }: BottomSheetShellProps) {
  // Android's Modal forwards a hardware Back key directly to onRequestClose,
  // even when the soft keyboard still owns the first step of Back.
  const requestClose = useCallback(() => {
    if (Platform.OS === 'android' && Keyboard.isVisible?.()) {
      Keyboard.dismiss();
      return;
    }
    onRequestClose();
  }, [onRequestClose]);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={requestClose}
    >
      {/*
              This <Modal> is its own native window — the same boundary the
              GestureHandlerRootView below is re-established for.
              `BlurWindow` declares it to the blur layer, which is the
              ONLY thing that lets a backdrop in here take an Android blur target:
              a BlurView in the app's own window would be a descendant of what it
              blurs, and that segfaults. See `blur/blur-target.tsx`.
            */}
      <BlurWindow>
        <SheetKeyboardSync keyboardHeight={keyboardHeight} />
        <GestureHandlerRootView style={styles.rootView}>{children}</GestureHandlerRootView>
      </BlurWindow>
    </Modal>
  );
}

/**
 * The native shell where the device has Bloom's native lens (Android 13+ with the module): the
 * sheet presents in the APP'S OWN window, through bloom's `<Portal>` and an `OverlayRoot`, as the
 * side drawers do. A `<Modal>` is a second native window, and a surface in it cannot refract what
 * is behind it (the lens has nothing to sample), so its controls would keep the shared paint. In
 * the app's window:
 *
 *  - the app's `GestureHandlerRootView` already covers it;
 *  - `SheetKeyboardSync` reads the app's one `<KeyboardProvider>` directly;
 *  - the surface is `modal`: `OverlayRoot`, through the app's `OverlayInertBoundary`, confines
 *    TalkBack, and consumes Android back via `onRequestClose`, newest surface first.
 */
function AppWindowShell({
  visible,
  onRequestClose,
  keyboardHeight,
  children,
}: BottomSheetShellProps) {
  if (!visible) return null;
  return (
    <Portal>
      <OverlayRoot onRequestClose={onRequestClose} modal>
        <SheetKeyboardSync keyboardHeight={keyboardHeight} />
        {children}
      </OverlayRoot>
    </Portal>
  );
}

/**
 * Native shell: the app's own window where the device has the lens AND a `<PortalProvider>` is
 * above the sheet, else RN's `<Modal>`. Without the provider the portal drops the sheet: a surface
 * host mounted beside the app's `PortalProvider` rather than under it (Mention 2.2.0) presented
 * nothing on an Android 13+ phone, not the account switcher, not a sign-in, not a confirm.
 */
export function NativeShell(props: BottomSheetShellProps) {
  const portalShown = usePortalProviderPresent();
  return getNativeLens() != null && portalShown ? (
    <AppWindowShell {...props} />
  ) : (
    <ModalShell {...props} />
  );
}

const BottomSheet = forwardRef(
  (props: BottomSheetProps, ref: React.ForwardedRef<BottomSheetRef>) => (
    <BottomSheetBase {...props} ref={ref} Shell={NativeShell} BackGesture={SurfaceBackGesture} />
  ),
);

BottomSheet.displayName = 'BottomSheet';

const styles = StyleSheet.create({
  rootView: {
    flex: 1,
  },
});

export default BottomSheet;

export type { BottomSheetProps, BottomSheetRef };

export { BottomSheet };
