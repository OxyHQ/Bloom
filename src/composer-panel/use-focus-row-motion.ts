import type { ComponentProps } from 'react';
import type Animated from 'react-native-reanimated';

export interface FocusMotionProps {
  expanded: boolean;
  onKeyboardClosed: () => void;
  duration: number;
  start: number;
  end: number;
  vertical: number;
  expandedInset: number;
  toolbar: number;
}

export interface FocusMotionStyles {
  editor: ComponentProps<typeof Animated.View>['style'];
  modes: ComponentProps<typeof Animated.View>['style'];
}

/** Platforms with CSS-style transitions animate the two layouts directly. */
export function useFocusRowMotion(_props: FocusMotionProps): FocusMotionStyles | null {
  return null;
}
