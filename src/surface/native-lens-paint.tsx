import type { ViewStyle } from 'react-native';

/**
 * Web draws no native lens: a surface keeps its CSS material. The Android lens and iOS glass
 * paint live in `native-lens-paint.native.tsx`, so a web bundle never carries them.
 */
export function hasNativeLensPaint(): boolean {
  return false;
}

interface PaintProps {
  geometry: ViewStyle;
  body: string;
  dark: boolean;
  rim: boolean;
  sheen: boolean;
  floating: boolean;
}

export function NativeLensPaint(_props: PaintProps): null {
  return null;
}
