import { useSyncExternalStore } from 'react';
import { Dimensions } from 'react-native';

/**
 * The system font scale (Dynamic Type on iOS, Font size on Android), read so that only a change of the
 * scale re-renders: a window resize or a rotation, which `useWindowDimensions` re-renders on, does not.
 * Every native `Button` reads it.
 */
function readFontScale(): number {
  const scale = Dimensions.get('window')?.fontScale;
  return typeof scale === 'number' && Number.isFinite(scale) && scale > 0 ? scale : 1;
}

function subscribe(listener: () => void) {
  const subscription = Dimensions.addEventListener('change', listener);
  return () => subscription.remove();
}

export function useFontScale(): number {
  return useSyncExternalStore(subscribe, readFontScale, () => 1);
}
