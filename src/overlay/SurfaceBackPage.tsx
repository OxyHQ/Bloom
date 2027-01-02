import { useContext, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { IS_WEB } from '../styles/platform';
import { SurfaceBackGesture } from './SurfaceBackGesture';
import { SurfacePageBackEnabled } from './context';
import { isPredictiveOverlayBackAvailable } from './use-predictive-overlay-back';

interface Props {
  children: ReactNode;
  enabled: boolean;
  open?: boolean;
  style?: StyleProp<ViewStyle>;
  onRequestClose: () => boolean;
  fade?: boolean;
}

/** Keep the same content mounted when a screen adds or clears its Back action. */
export function SurfaceBackPage(props: Props) {
  if (!isPredictiveOverlayBackAvailable()) return <>{props.children}</>;
  return <PagePreview {...props} />;
}

function PagePreview({ children, open, enabled, style, onRequestClose, fade = false }: Props) {
  const shellEnabled = useContext(SurfacePageBackEnabled);
  const position = useSharedValue(1);
  const motion = useAnimatedStyle(
    () => ({ opacity: fade ? position.value : 1, transform: [{ scale: position.value }] }),
    IS_WEB ? [position, fade] : undefined,
  );
  return (
    <Animated.View style={[style, motion]}>
      <SurfaceBackGesture
        kind="custom"
        open
        enabled={enabled && (open ?? shellEnabled)}
        position={position}
        onRequestClose={onRequestClose}
      />
      {children}
    </Animated.View>
  );
}
