import { cancelAnimation, useSharedValue, withSpring } from 'react-native-reanimated';
import { Button } from '../button';
import { usePredictiveOverlayBack } from '../overlay/use-predictive-overlay-back';
import { SNAP_BACK_SPRING } from './constants';
import {
  createZoomableMediaGallery,
  type GalleryBackGestureProps,
} from './ZoomableMediaGalleryBase';

const BACK_SCALE = 0.8;

function GalleryBackGesture({ scale, onCommit }: GalleryBackGestureProps) {
  const from = useSharedValue(1);
  return usePredictiveOverlayBack({
    enabled: true,
    onStart: () => {
      'worklet';
      // A second gesture can interrupt the spring returning from the first.
      cancelAnimation(scale);
      from.value = scale.value;
    },
    onProgress: (progress) => {
      'worklet';
      scale.value = from.value + (BACK_SCALE - from.value) * progress;
    },
    onCancel: () => {
      'worklet';
      scale.value = withSpring(1, { ...SNAP_BACK_SPRING, overshootClamping: true });
    },
    onCommit,
  });
}

export const ZoomableMediaGallery = createZoomableMediaGallery(Button, GalleryBackGesture);
export default ZoomableMediaGallery;
