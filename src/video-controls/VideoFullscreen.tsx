import { useEffect, type ReactElement } from 'react';
import { StatusBar, StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Dialog } from '../dialog/Dialog';
import { IS_WEB } from '../styles/platform';
import { requestVideoLandscape, type VideoOrientation } from './video-orientation';

export interface VideoFullscreenProps {
  children: ReactElement;
  onClose: () => void;
  /** Decoded width divided by height. Square, portrait and unknown sizes keep the host policy. */
  aspectRatio?: number;
  /** An optional host capability, e.g. expo-screen-orientation on Android. */
  orientation?: VideoOrientation;
  testID?: string;
}

/** Mount from renderSurface while the native player is fullscreen. The
 * decoder, playback session and controls stay above the moving picture. */
export function VideoFullscreen({
  children,
  onClose,
  aspectRatio,
  orientation,
  testID,
}: VideoFullscreenProps) {
  const wide = aspectRatio !== undefined && Number.isFinite(aspectRatio) && aspectRatio > 1;
  useEffect(() => {
    if (!IS_WEB && wide && orientation) return requestVideoLandscape(orientation);
  }, [wide, orientation]);

  return (
    <Dialog
      startOpen
      presentation="fullscreen"
      material="flat"
      testID={testID}
      contentPadding={0}
      scrollable={false}
      onClose={onClose}
      dismissOnBack
    >
      {!IS_WEB && <StatusBar hidden />}
      <SafeAreaView style={styles.frame}>{children}</SafeAreaView>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  frame: { flex: 1, backgroundColor: 'black' },
});
