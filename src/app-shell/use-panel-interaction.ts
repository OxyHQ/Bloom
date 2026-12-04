import { type ComponentRef, type RefObject, useEffect, useRef } from 'react';
import { BackHandler, Keyboard, Platform, type View } from 'react-native';
import { useAccessibilityFocus } from '../hooks/use-accessibility-focus';
import { firstTabbableWithin, listenForEscape, wrapTab } from '../overlay/modal-keyboard';
import { hasActiveOverlays } from '../overlay/stack';
import { acquireBackOwnership } from '../overlay/back-ownership';
import type { ViewRef } from '../styles/native-refs';

/**
 * Interaction only for a selected compact panel. AppShell owns its layout and motion.
 *
 *   open    Escape (web) and back (Android) close it
 *   modal   it covers the workspace: focus moves in on open, Tab is kept
 *           inside, and focus goes back to the opener on close (web); on
 *           native the keyboard goes down as it opens — a composer that had
 *           the focus (say, regained after a sheet closed) otherwise kept the
 *           keyboard up under the drawer (Android 16). Nothing refocuses the
 *           composer on close.
 *
 * Any portaled overlay above (a dialog, a menu) takes all of it first.
 */
export function usePanelInteraction(
  open: boolean,
  modal: boolean,
  close: () => void,
): RefObject<ViewRef | null> {
  const ref = useAccessibilityFocus<ComponentRef<typeof View>>(modal);
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    if (!open) return;
    if (Platform.OS !== 'web') {
      if (modal) Keyboard?.dismiss?.();
      const release = Platform.OS === 'android' ? acquireBackOwnership() : undefined;
      const subscription = BackHandler?.addEventListener('hardwareBackPress', () => {
        if (hasActiveOverlays()) return false;
        closeRef.current();
        return true;
      });
      return () => {
        subscription?.remove();
        release?.();
      };
    }
    if (typeof window === 'undefined') return;
    // This ref is a native View on native, a DOM host on web.
    const node = ref.current as unknown as HTMLElement | null;
    const opener = document.activeElement as HTMLElement | null;
    const focusFirst = () => {
      const first = firstTabbableWithin(node);
      if (first) first.focus();
      else node?.focus({ preventScroll: true });
    };
    if (modal) focusFirst();
    const onFocus = (event: FocusEvent) => {
      if (modal && !hasActiveOverlays() && node && !node.contains(event.target as Node))
        focusFirst();
    };
    const onTab = (event: KeyboardEvent) => {
      if (modal && !event.defaultPrevented && !hasActiveOverlays()) wrapTab(event, node);
    };
    const stopEscape = listenForEscape(
      () => !hasActiveOverlays(),
      () => closeRef.current(),
    );
    // Capture: a text field inside the drawer stops its own keydowns (see
    // `overlay/modal-keyboard.ts`), and Tab must wrap from there too.
    window.addEventListener('keydown', onTab, true);
    document.addEventListener('focusin', onFocus);
    return () => {
      stopEscape();
      window.removeEventListener('keydown', onTab, true);
      document.removeEventListener('focusin', onFocus);
      if (opener?.isConnected) opener.focus();
    };
  }, [open, modal, ref]);
  return ref;
}
