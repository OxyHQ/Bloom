import { IS_WEB } from '../styles/platform';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { type LayoutChangeEvent, useWindowDimensions, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useDialogContext } from './context';
import { DetailDialogEnteredContext } from './context';
import { usePrefersReducedMotion } from '../hooks/use-prefers-reduced-motion';
const AnimatedView = Animated.createAnimatedComponent(View);
function phase(start: number, end: number, value: number) {
  'worklet';
  const t = Math.min(1, Math.max(0, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
export function GenieSurface({
  children,
  corner = false,
}: {
  children: ReactNode;
  corner?: boolean;
}) {
  const { isClosing = false } = useDialogContext();
  const reduced = usePrefersReducedMotion();
  const progress = useSharedValue(reduced ? 0 : 1);
  // The measured height, read only by the worklet: a shared value, so a measure
  // updates the style on the UI thread without a render or a new worklet.
  const height = useSharedValue(280);
  const onLayout = useCallback(
    (event: LayoutChangeEvent) => {
      height.value = event.nativeEvent.layout.height || 280;
    },
    [height],
  );
  const [entered, setEntered] = useState(reduced || !corner);
  const { height: viewportHeight } = useWindowDimensions();
  useEffect(() => {
    progress.value = withTiming(isClosing ? 1 : 0, {
      duration: reduced ? 0 : 480,
      easing: Easing.bezier(0.42, 0, 0.58, 1),
    });
  }, [isClosing, progress, reduced]);
  useEffect(() => {
    if (isClosing || !corner) return;
    const timer = setTimeout(() => setEntered(true), reduced ? 0 : 480);
    return () => clearTimeout(timer);
  }, [isClosing, corner, reduced]);
  const style = useAnimatedStyle(
    () => {
      const p = reduced ? 0 : progress.value;
      const measured = height.value;
      const extension = 64 * phase(0, 0.42, p);
      const swallow = phase(0.32, 1, p);
      const stretch = Math.max(0.001, ((measured + extension) * (1 - swallow)) / measured);
      return {
        opacity: 1 - phase(0.94, 1, p),
        transform: [
          {
            translateY: corner
              ? viewportHeight * swallow * 0.5
              : extension + (measured * (1 - stretch)) / 2,
          },
          { translateX: corner ? 24 * phase(0, 0.72, p) : 0 },
          { scaleX: corner ? 1 - 0.88 * swallow : 1 },
          { scaleY: stretch },
        ],
      };
    },
    IS_WEB ? [progress, reduced, corner, height, viewportHeight] : undefined,
  );
  return (
    <DetailDialogEnteredContext.Provider value={entered}>
      <AnimatedView onLayout={onLayout} style={[corner ? { flex: 1, minHeight: 0 } : {}, style]}>
        {children}
      </AnimatedView>
    </DetailDialogEnteredContext.Provider>
  );
}
export function DetailDialogMotion({ children }: { children: ReactNode }) {
  return <GenieSurface corner>{children}</GenieSurface>;
}
