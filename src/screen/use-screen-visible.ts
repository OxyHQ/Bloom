import { useContext } from 'react';
import { useAppForeground } from '../hooks/use-app-state';
import { ScreenHostContext, useScreenContext } from './context';

/**
 * A route can render components directly or through a Screen. Both its host
 * and any surrounding Screen must be active while the app is in front.
 */
export function useScreenVisible(): boolean {
  const host = useContext(ScreenHostContext);
  const screen = useScreenContext();
  return useAppForeground() && host.active && (screen?.active ?? true);
}
