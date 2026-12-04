import { Platform } from 'react-native';
import { getLensExpo } from '../../lens/expo';
import type { Lens } from './native-lens';

const MIN_ANDROID_API = 33;

/** The lens on Android 13+ in a binary built with it; `null` anywhere else. */
export function loadNativeLens(): Lens | null {
  if (Platform.OS !== 'android' || Number(Platform.Version) < MIN_ANDROID_API) return null;
  if (typeof require !== 'function') return null;
  try {
    if (!getLensExpo()?.requireOptionalNativeModule?.('BloomLensMenu')) return null;
    return require('../../lens') as Lens;
  } catch {
    return null;
  }
}
