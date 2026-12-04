import { requireNativeComponent, UIManager, type ViewProps } from 'react-native';
import { bandWidth, bandGap, recordingBands } from '../chat-composer/recording-meter.generated';
import { RecordingBands } from './RecordingBands';

type NativeProps = ViewProps & { ink: string; running: boolean };
const name = 'BloomRecordingMeterV1';
let nativeView: ReturnType<typeof requireNativeComponent<NativeProps>> | null | undefined;

function getRecordingMeter() {
  if (nativeView === undefined) {
    nativeView = UIManager?.hasViewManagerConfig?.(name)
      ? requireNativeComponent<NativeProps>(name)
      : null;
  }
  return nativeView;
}
const size = {
  width: recordingBands.length * bandWidth + (recordingBands.length - 1) * bandGap,
  height: Math.max(...recordingBands.map((band) => band.height)),
};

export function RecordingMeter({ color, active }: { color: string; active: boolean }) {
  const Native = getRecordingMeter();
  return Native ? (
    <Native style={size} ink={color} running={active} />
  ) : (
    <RecordingBands color={color} active={active} />
  );
}
