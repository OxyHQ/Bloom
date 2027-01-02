import { optionalNativeView } from '../../platform-surface/native-view';
import {
  Platform,
  View,
  type HostComponent,
  type NativeSyntheticEvent,
  type ViewProps,
} from 'react-native';

export interface PredictiveBackHostProps extends ViewProps {
  enabled: boolean;
  destinationTag: number;
  sessionKey: string;
  settledGestureId: number;
  onBackCommitted: (event: NativeSyntheticEvent<{ sessionKey: string; gestureId: number }>) => void;
}

let nativeHost: HostComponent<PredictiveBackHostProps> | null | undefined;
function loadNativeHost() {
  if (Platform.OS !== 'android') return null;
  if (nativeHost === undefined) {
    nativeHost = optionalNativeView<PredictiveBackHostProps>('BloomPredictiveBackHost');
  }
  return nativeHost;
}

export const isPredictiveBackAvailable = (): boolean => loadNativeHost() !== null;

/** Native rendering and gesture ownership; no JavaScript work per frame. */
export function PredictiveBackHost({
  enabled,
  destinationTag,
  sessionKey,
  settledGestureId,
  onBackCommitted,
  ...props
}: PredictiveBackHostProps) {
  const NativeHost = loadNativeHost();
  return NativeHost ? (
    <NativeHost
      {...props}
      enabled={enabled}
      destinationTag={destinationTag}
      sessionKey={sessionKey}
      settledGestureId={settledGestureId}
      onBackCommitted={onBackCommitted}
    />
  ) : (
    <View {...props} />
  );
}
