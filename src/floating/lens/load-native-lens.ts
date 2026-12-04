import type { Lens } from './native-lens';

/**
 * The lens is Android's (`load-native-lens.native.ts`): web never resolves it, so a web bundle
 * carries none of `@oxy.so/bloom/lens`.
 */
export function loadNativeLens(): Lens | null {
  return null;
}
