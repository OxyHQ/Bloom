import type { TextInputInstance } from 'react-native';
import type { KeyboardImageProps } from './types';

const noBinding = (_editor: TextInputInstance | null) => {};
export function useKeyboardImage(
  _onImage: KeyboardImageProps['onKeyboardImage'],
  _onError: KeyboardImageProps['onKeyboardImageError'],
  _scope?: string,
) {
  return noBinding;
}
