import {
  Easing,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { useScreenContext } from '../screen/context';
import type { FocusMotionProps, FocusMotionStyles } from './use-focus-row-motion';

/** Gboard owns predictive back. Its window insets supply the exact opening, reversal
 * and closing fractions, even when the user pauses halfway through the gesture. */
export function useFocusRowMotion({
  expanded,
  onKeyboardClosed,
  duration,
  start,
  end,
  vertical,
  expandedInset,
  toolbar,
}: FocusMotionProps): FocusMotionStyles | null {
  const keyboard = useScreenContext()?.keyboardMotion;
  const editingWithIme = useSharedValue(false);
  const focus = useDerivedValue(
    () =>
      withTiming(expanded ? 1 : 0, {
        duration,
        easing: Easing.out(Easing.quad),
      }),
    [expanded, duration],
  );
  useAnimatedReaction(
    () => (expanded ? (keyboard?.progress.value ?? 0) : -1),
    (progress, previous) => {
      if (progress < 0) {
        editingWithIme.value = false;
      } else if (progress >= 0.999) {
        editingWithIme.value = true;
      } else if (progress <= 0 && previous != null && previous > 0) {
        // Preserve the committed collapsed frame until the editor's blur is delivered.
        editingWithIme.value = true;
        runOnJS(onKeyboardClosed)();
      }
    },
    [expanded, keyboard, onKeyboardClosed, editingWithIme],
  );
  const extent = useDerivedValue(() => {
    if (keyboard && (editingWithIme.value || !expanded)) {
      return Math.min(focus.value, Math.max(0, keyboard.progress.value));
    }
    return focus.value;
  }, [expanded, keyboard, keyboard?.progress, editingWithIme, focus]);
  const editor = useAnimatedStyle(() => {
    const t = extent.value;
    return {
      marginStart: start + (expandedInset - start) * t,
      marginEnd: end + (expandedInset - end) * t,
      paddingTop: vertical + (5 - vertical) * t,
      paddingBottom: vertical + (toolbar - vertical) * t,
    };
  }, [start, end, expandedInset, vertical, toolbar, extent]);
  const modes = useAnimatedStyle(
    () => ({
      opacity: extent.value,
      transform: [{ translateY: 4 * (1 - extent.value) }],
    }),
    [extent],
  );
  return keyboard ? { editor, modes } : null;
}
