import { useLayoutEffect, useState, type ReactElement } from 'react';
import { Dimensions, StatusBar, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Dialog } from '../dialog/Dialog';
import { useWindowSizeWhile } from '../hooks/use-width-class';
import { IS_WEB } from '../styles/platform';
import { requestVideoLandscape, type VideoOrientation } from './video-orientation';

export interface VideoFullscreenProps {
  children: ReactElement;
  onClose: () => void;
  /** Keep mounted and toggle this prop to return inline after the window rotates. */
  open?: boolean;
  /** Decoded width divided by height. Square, portrait and unknown sizes keep the host policy. */
  aspectRatio?: number;
  /** An optional host capability, e.g. expo-screen-orientation on Android. */
  orientation?: VideoOrientation;
  testID?: string;
}

/** Keep this wrapper in renderSurface. The decoder, playback session and
 * controls stay mounted as the picture moves into and out of the dialog. */
export function VideoFullscreen({
  children,
  onClose,
  open = true,
  aspectRatio,
  orientation,
  testID,
}: VideoFullscreenProps) {
  const wide = aspectRatio !== undefined && Number.isFinite(aspectRatio) && aspectRatio > 1;
  const [restorePortrait, setRestorePortrait] = useState(false);
  useLayoutEffect(() => {
    if (!open || IS_WEB || !wide || !orientation) return;
    const window = Dimensions.get('window');
    if (window.height > window.width) setRestorePortrait(true);
    return requestVideoLandscape(orientation);
  }, [open, wide, orientation]);

  // The lock can resolve before Android delivers the portrait viewport.
  // Read the same snapshot as the shell and return inline in that render.
  const returning = !open && restorePortrait;
  const window = useWindowSizeWhile(returning);
  const rotating = returning && window.width > window.height;
  useLayoutEffect(() => {
    if (!returning) return;
    if (!rotating) {
      setRestorePortrait(false);
      return;
    }
    // Split windows and orientation policies can decline rotation.
    const timeout = setTimeout(() => setRestorePortrait(false), 1800);
    return () => clearTimeout(timeout);
  }, [returning, rotating]);

  if (!open && !rotating) return children;
  return (
    <Dialog
      open
      presentation="fullscreen"
      material="flat"
      testID={testID}
      contentPadding={0}
      scrollable={false}
      onClose={onClose}
      dismissOnBack
    >
      {!IS_WEB && open && <StatusBar hidden />}
      <SafeAreaView style={styles.frame}>{children}</SafeAreaView>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: 'black' },
});
