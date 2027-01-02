import { useLayoutEffect, useRef } from 'react';
import { Platform } from 'react-native';
import {
  SensorType,
  useAnimatedSensor,
  useAnimatedReaction,
  runOnJS,
  type SharedValue,
  type Value3D,
} from 'react-native-reanimated';
import { useAppForeground } from '../hooks/use-app-state';
import { IS_WEB } from '../styles/platform';

export const canShakePrint =
  (Platform.OS === 'android' || Platform.OS === 'ios') &&
  typeof useAnimatedSensor === 'function' &&
  !!SensorType?.ACCELEROMETER;
const sampling = { interval: 60, adjustToInterfaceOrientation: false };
const threshold = (2.5 * 9.80665) ** 2;

/** Only the threshold crossing reaches JS. No samples are retained or sent. */
function Develop({ onShake, gravity }: { onShake: () => void; gravity?: SharedValue<Value3D> }) {
  const { sensor } = useAnimatedSensor(SensorType.ACCELEROMETER, sampling);
  const current = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    current.current = onShake;
    return () => {
      current.current = null;
    };
  }, [onShake]);
  const complete = () => current.current?.();
  useAnimatedReaction(
    () => {
      const motion = sensor.value;
      const g = gravity?.value;
      const x = motion.x + (g?.x ?? 0);
      const y = motion.y + (g?.y ?? 0);
      const z = motion.z + (g?.z ?? 0);
      return x * x + y * y + z * z > threshold;
    },
    (shaken, previous) => {
      // A shared sensor can have a value left by another photo on mount.
      if (shaken && previous === false) runOnJS(complete)();
    },
    IS_WEB ? [sensor, gravity, complete] : undefined,
  );
  return null;
}

function AndroidPrint({ onShake }: { onShake: () => void }) {
  // Reanimated's Android accelerometer is linear acceleration. Core Motion
  // reports the full vector including gravity, as did the native story canvas.
  const { sensor } = useAnimatedSensor(SensorType.GRAVITY, sampling);
  return <Develop onShake={onShake} gravity={sensor} />;
}

/** Unmounting the print, developing it or leaving the foreground unsubscribes. */
export function StoryPrintShake({ onShake }: { onShake: () => void }) {
  const foreground = useAppForeground();
  if (!foreground || !canShakePrint) return null;
  return Platform.OS === 'android' ? (
    <AndroidPrint onShake={onShake} />
  ) : (
    <Develop onShake={onShake} />
  );
}
