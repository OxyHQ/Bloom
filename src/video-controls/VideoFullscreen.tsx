import { useContext, useLayoutEffect, useState, type ReactElement } from 'react';
import { Dimensions, StatusBar, StyleSheet } from 'react-native';
import { SafeAreaFrameContext, SafeAreaView } from 'react-native-safe-area-context';
import { useRetainViewport } from '../app-shell/context';
import { Dialog } from '../dialog/Dialog';
import { RetainedFullscreenExit } from '../dialog/context';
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

  const retain = useRetainViewport();
  useLayoutEffect(() => {
    if (restorePortrait) return retain?.();
  }, [restorePortrait, retain]);

  const returning = !open && restorePortrait;
  const window = useWindowSizeWhile(returning);
  // Safe area and window events arrive independently on Android. Wait
  // for both, or the landscape cutout briefly shifts the inline picture.
  const safeFrame = useContext(SafeAreaFrameContext);
  const rotating =
    returning &&
    (window.width > window.height || (safeFrame != null && safeFrame.width > safeFrame.height));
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
    <RetainedFullscreenExit.Provider value={rotating}>
      <Dialog
        open
        presentation="fullscreen"
        material="flat"
        backdrop={{ dimOpacity: 0, blurIntensity: 0 }}
        testID={testID}
        contentPadding={0}
        scrollable={false}
        onClose={onClose}
        dismissOnBack={open}
        dismissOnBackdrop={open}
      >
        {!IS_WEB && open && <StatusBar hidden />}
        <SafeAreaView style={styles.frame}>
          <RetainedFullscreenExit.Provider value={false}>
            {children}
          </RetainedFullscreenExit.Provider>
        </SafeAreaView>
      </Dialog>
    </RetainedFullscreenExit.Provider>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: 'black' },
});
