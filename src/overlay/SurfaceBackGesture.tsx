import { useLayoutEffect, useRef } from 'react';
import { Platform } from 'react-native';
import {
  type SharedValue,
  executeOnUIRuntimeSync,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  usePredictiveOverlayBack,
  isPredictiveOverlayBackAvailable,
} from './use-predictive-overlay-back';

export type SurfaceBackGestureProps = {
  open: boolean;
  enabled: boolean;
  /** False if the latest close policy handled Back within this surface instead. */
  onRequestClose: () => boolean;
  position: SharedValue<number>;
} & (
  | { kind: 'bottom'; height: SharedValue<number> }
  | { kind: 'card'; backdrop: SharedValue<number> }
  | { kind: 'side' | 'custom' }
);

/** Keep hardware Back and the shell's existing animation on every other build. */
export function SurfaceBackGesture(props: SurfaceBackGestureProps) {
  return Platform.OS === 'android' && isPredictiveOverlayBackAvailable() ? (
    <BackPreview {...props} />
  ) : null;
}

function BackPreview(props: SurfaceBackGestureProps) {
  const { kind, enabled, open, onRequestClose, position } = props;
  const height = props.kind === 'bottom' ? props.height : undefined;
  const backdrop = props.kind === 'card' ? props.backdrop : undefined;
  const active = useSharedValue(false);
  const start = useSharedValue(0);
  const startFade = useSharedValue(1);

  // Drive the same value as a drag or dismissal, so the existing exit can
  // continue from the finger. No second sheet or separate backdrop animation.
  const restore = (immediate = false) => {
    'worklet';
    if (!active.value) return;
    active.value = false;
    const rest = kind === 'bottom' ? 0 : 1;
    position.value = immediate ? rest : withTiming(rest, { duration: 165 });
    if (backdrop) backdrop.value = immediate ? 1 : withTiming(1, { duration: 165 });
  };
  const registered = open && enabled;
  const previous = useRef(registered);
  const pending = useRef<number | null>(null);
  useLayoutEffect(
    () => () => {
      if (pending.current !== null) cancelAnimationFrame(pending.current);
      pending.current = null;
    },
    [registered],
  );
  useLayoutEffect(() => {
    // A header can acquire its own back step during a swipe. Stop previewing
    // without invoking it, and never reset the values of an actual exit.
    if (previous.current && !registered && open) executeOnUIRuntimeSync(restore)(true);
    previous.current = registered;
  }, [open, registered, restore]);

  return usePredictiveOverlayBack({
    enabled: registered,
    onStart: () => {
      'worklet';
      active.value = true;
      start.value = position.value;
      startFade.value = backdrop?.value ?? 1;
    },
    onProgress: (fraction) => {
      'worklet';
      if (!active.value) return;
      const progress = Math.max(0, Math.min(1, fraction));
      if (height) {
        const distance = Math.min(96, height.value * 0.35);
        position.value = start.value + Math.max(0, distance - start.value) * progress;
      } else {
        const amount = kind === 'card' ? 0.32 : kind === 'custom' ? 0.09 : 0.22;
        position.value = start.value * (1 - amount * progress);
        if (backdrop) backdrop.value = startFade.value * (1 - 0.42 * progress);
      }
    },
    onCancel: () => {
      'worklet';
      restore();
    },
    onCommit: () => {
      if (!onRequestClose()) {
        executeOnUIRuntimeSync(restore)();
      } else if (kind === 'side' || kind === 'custom') {
        // A controlled panel can decline the request by keeping open=true.
        // A real exit disables registration and cancels this check.
        if (pending.current !== null) cancelAnimationFrame(pending.current);
        pending.current = requestAnimationFrame(() => {
          pending.current = null;
          executeOnUIRuntimeSync(restore)();
        });
      }
    },
  });
}
