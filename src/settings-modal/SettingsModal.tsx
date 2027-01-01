import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Screen, ScreenScrollView } from '../screen/index';
import { ScrollArea } from '../layout/ScrollArea';
import { SurfaceBackGesture } from '../overlay/SurfaceBackGesture';
import { isPredictiveOverlayBackAvailable } from '../overlay/use-predictive-overlay-back';
import { IS_WEB } from '../styles/platform';
import { createSettings, type SettingsBackFrameProps } from './SettingsModalBase';

function PagePreview({ children, open, enabled, onRequestClose }: SettingsBackFrameProps) {
  const position = useSharedValue(1);
  const motion = useAnimatedStyle(
    () => ({ opacity: position.value, transform: [{ scale: position.value }] }),
    IS_WEB ? [position] : undefined,
  );
  return (
    <Animated.View style={[{ flex: 1, minWidth: 0 }, motion]}>
      <SurfaceBackGesture
        kind="custom"
        open={open}
        enabled={enabled}
        position={position}
        onRequestClose={onRequestClose}
      />
      {children}
    </Animated.View>
  );
}

function SettingsBackFrame(props: SettingsBackFrameProps) {
  const { children, page, enabled, open, position, backdrop, onRequestClose } = props;
  if (!isPredictiveOverlayBackAvailable()) return children;
  // A compact page owns the gesture inside the painted surface. Keep the
  // panel registered separately so switching levels cancels its own preview.
  return (
    <>
      <SurfaceBackGesture
        kind="card"
        open={open}
        enabled={enabled && !page}
        position={position}
        backdrop={backdrop}
        onRequestClose={onRequestClose}
      />
      {page ? <PagePreview {...props} /> : children}
    </>
  );
}

export const { SettingsModal } = createSettings(
  { Screen, ScreenScrollView },
  ScrollArea,
  null,
  null,
  SettingsBackFrame,
);
