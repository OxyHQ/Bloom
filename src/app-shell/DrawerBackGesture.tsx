import {
  cancelAnimation,
  type SharedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { usePredictiveOverlayBack } from '../overlay/use-predictive-overlay-back';
import { DRAWER_EASE, DRAWER_MS } from './use-drawer-swipe';

/** The drawer remains modal and focused until the system confirms dismissal. */
export function DrawerBackGesture({
  inFlow,
  progress,
  onClose,
}: {
  inFlow: boolean;
  progress: SharedValue<number>;
  onClose: () => void;
}) {
  const from = useSharedValue(1);
  return usePredictiveOverlayBack({
    enabled: true,
    inFlow,
    onStart: () => {
      'worklet';
      // Take over an opening animation or an interrupted cancellation in place.
      cancelAnimation(progress);
      from.value = progress.value;
    },
    onProgress: (value) => {
      'worklet';
      progress.value = from.value * (1 - value);
    },
    onCancel: () => {
      'worklet';
      progress.value = withTiming(1, { duration: DRAWER_MS, easing: DRAWER_EASE });
    },
    onCommit: onClose,
  });
}
