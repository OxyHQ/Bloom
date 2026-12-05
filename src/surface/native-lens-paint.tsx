import type { NativeLensPaint as NativePaint } from './native-lens-paint.native';

/**
 * Web draws no native lens: a surface keeps its CSS material. The Android lens and iOS glass
 * paint live in `native-lens-paint.native.tsx`, so a web bundle never carries them.
 */
export function hasNativeLensPaint(): boolean {
  return false;
}

export function NativeLensPaint(_props: Parameters<typeof NativePaint>[0]): null {
  return null;
}
