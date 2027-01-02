import type { ComponentRef, ComponentType, RefAttributes } from 'react';
import type { LayoutRectangle, ScrollView, ScrollViewProps, View, ViewProps } from 'react-native';

export interface ScreenKeyboardComponents {
  /** The controller's window coordinate space, including its native resize events. */
  useWindowDimensions?: () => { width: number; height: number };
  /** Present on controllers with native screen-position support. */
  KeyboardControllerNative?: { viewPositionInWindow?: (tag: number) => Promise<LayoutRectangle> };
  KeyboardAvoidingView: ComponentType<
    ViewProps &
      RefAttributes<ComponentRef<typeof View>> & {
        enabled?: boolean;
        automaticOffset: boolean;
        keyboardVerticalOffset?: number;
        behavior: 'padding';
      }
  >;
  KeyboardAwareScrollView: ComponentType<
    ScrollViewProps &
      RefAttributes<ComponentRef<typeof ScrollView>> & {
        enabled?: boolean;
        bottomOffset?: number;
        extraKeyboardSpace?: number;
      }
  >;
  KeyboardStickyView: ComponentType<ViewProps & { enabled?: boolean }>;
}

let components: ScreenKeyboardComponents | undefined;

/** Resolve the optional native integration only when a screen or chat follows the keyboard. */
export function getScreenKeyboardComponents(): ScreenKeyboardComponents {
  if (components) return components;
  if (typeof require === 'function') {
    try {
      const keyboardController = require('react-native-keyboard-controller');
      if (keyboardController.KeyboardAwareScrollView && keyboardController.KeyboardStickyView) {
        const resolved: ScreenKeyboardComponents = keyboardController;
        components = resolved;
        return resolved;
      }
    } catch {
      // Report the requested integration rather than silently losing focused-input visibility.
    }
  }
  throw new Error(
    'Following the keyboard requires react-native-keyboard-controller and its KeyboardProvider.',
  );
}
