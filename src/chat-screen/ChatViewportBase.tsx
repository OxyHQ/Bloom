import { View } from 'react-native';
import { usePlatformWindow } from '../platform-surface/context';
import type { ScreenKeyboardComponents } from '../screen/keyboard-components';
import type { ChatViewportProps } from './types';

const layout = { flex: 1, minWidth: 0, minHeight: 0 } as const;

/**
 * Keep the entire conversation above the software keyboard. Resizing the
 * viewport keeps the end of an inverted list anchored to its composer.
 * Measure in window coordinates so a sheet, header or safe area above the
 * chat never has to supply a manual offset. Oxy hosts provide KeyboardProvider.
 */
export function createChatViewport(
  keyboard: (() => Pick<ScreenKeyboardComponents, 'KeyboardAvoidingView'>) | null,
) {
  return function ChatViewport({ active = true, children, style, testID }: ChatViewportProps) {
    const window = usePlatformWindow();
    if (!keyboard || window != null) {
      return (
        <View testID={testID} style={[layout, style]}>
          {children}
        </View>
      );
    }
    const { KeyboardAvoidingView } = keyboard();
    return (
      <KeyboardAvoidingView
        automaticOffset
        behavior="padding"
        enabled={active}
        testID={testID}
        style={[layout, style]}
      >
        {children}
      </KeyboardAvoidingView>
    );
  };
}
