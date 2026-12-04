/** Standalone connection reporter using browser network events. */
import { useConnectionStatusToasts, type ConnectionStatusToastsProps } from './shared';
import { useNetworkStatus } from './use-network-status.web';

/** Mount once at the app root. Renders nothing. */
export function ConnectionStatusToasts(props: ConnectionStatusToastsProps = {}): null {
  useConnectionStatusToasts(useNetworkStatus().online, props);
  return null;
}

ConnectionStatusToasts.displayName = 'ConnectionStatusToasts';
