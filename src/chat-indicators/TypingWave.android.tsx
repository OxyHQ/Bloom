import { requireNativeComponent, UIManager, type ViewProps } from 'react-native';
import { typingHeight, typingLift, typingWidth } from './typing-wave.generated';
import type { TypingWaveProps } from './TypingWaveFallback';

type NativeProps = ViewProps & { diameter: number; ink: string; running: boolean };
const name = 'BloomTypingWaveV1';
let nativeView: ReturnType<typeof requireNativeComponent<NativeProps>> | null | undefined;

export function TypingWave({ size, color, animate }: TypingWaveProps) {
  if (nativeView === undefined) {
    nativeView = UIManager?.hasViewManagerConfig?.(name)
      ? requireNativeComponent<NativeProps>(name)
      : null;
  }
  const Native = nativeView;
  if (!Native) {
    const { TypingWave: Fallback } =
      require('./TypingWaveFallback') as typeof import('./TypingWaveFallback');
    return <Fallback size={size} color={color} animate={animate} />;
  }
  // The previous dots can lift past their row. Give the painter that same headroom while
  // keeping the row's measured height and its baseline beside the label unchanged.
  const height = Math.ceil(size * (1 + 2 * typingLift));
  const margin = (typingHeight(size) - height) / 2;
  return (
    <Native
      diameter={size}
      ink={color}
      running={animate}
      style={{ width: typingWidth(size), height, marginVertical: margin }}
    />
  );
}
