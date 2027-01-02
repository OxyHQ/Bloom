import { useEffect } from 'react';
import { BackHandler, Platform } from 'react-native';
import { isPredictiveBackAvailable } from './PredictiveBackHost';
import { supportsPredictiveNavigation } from './predictive-navigation';

type NativeBackHandler = typeof BackHandler & {
  setNativeNavigationEnabled?: (enabled: boolean) => void;
};
let owners = 0;

/** Share one native mode across overlapping Expo stack scenes and tab providers.
 * The focused navigator still decides which surface may handle Back. */
export function usePredictiveBackRuntime(navigation?: object): void {
  const available =
    Platform.OS === 'android' &&
    navigation != null &&
    isPredictiveBackAvailable() &&
    supportsPredictiveNavigation(navigation);
  useEffect(() => {
    const handler = BackHandler as NativeBackHandler;
    if (!available || typeof handler.setNativeNavigationEnabled !== 'function') return;
    if (owners++ === 0) handler.setNativeNavigationEnabled(true);
    let released = false;
    return () => {
      if (released) return;
      released = true;
      if (--owners === 0) handler.setNativeNavigationEnabled?.(false);
    };
  }, [available]);
}
