/** Standalone connection reporter for roots without a BloomProvider. */
import { useEffect } from 'react';

import { loadNetInfo, warnNetInfoUnavailable } from './netinfo';
import { useConnectionStatusToasts, type ConnectionStatusToastsProps } from './shared';
import { useNetworkStatus } from './use-network-status';

/** Mount once at the app root. Renders nothing. */
export function ConnectionStatusToasts(props: ConnectionStatusToastsProps = {}): null {
  // Without netinfo the status stays online, so the component is inert instead
  // of broken; the warning says why no toast will ever appear.
  useEffect(() => {
    if (!loadNetInfo()) warnNetInfoUnavailable();
  }, []);

  useConnectionStatusToasts(useNetworkStatus().online, props);
  return null;
}

ConnectionStatusToasts.displayName = 'ConnectionStatusToasts';
