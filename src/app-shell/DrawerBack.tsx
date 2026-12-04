import {
  useCallback,
  useState,
  useRef,
  useLayoutEffect,
  useSyncExternalStore,
  type ComponentType,
} from 'react';
import {
  Platform,
  Pressable,
  UIManager,
  requireNativeComponent,
  type NativeSyntheticEvent,
  type ViewProps,
} from 'react-native';
import Animated, {
  cancelAnimation,
  runOnJS,
  useEvent,
  useSharedValue,
  withTiming,
  type SharedValue,
} from 'react-native-reanimated';
import { hasActiveOverlays, subscribeActiveOverlays } from '../overlay/stack';
import { DRAWER_EASE, DRAWER_MS } from './use-drawer-swipe';

type BackInput = NativeSyntheticEvent<{
  phase: 'start' | 'progress' | 'cancel' | 'commit';
  progress: number;
}>;

interface NativeProps extends ViewProps {
  ownsBack: boolean;
  acknowledgement: number;
  onDrawerBack: (event: BackInput) => void;
}

let host: ComponentType<NativeProps> | null | undefined;

function nativeHost() {
  if (host === undefined) {
    host =
      Platform.OS === 'android' &&
      Number(Platform.Version) >= 34 &&
      UIManager.getViewManagerConfig?.('BloomDrawerBack')
        ? Animated.createAnimatedComponent(requireNativeComponent<NativeProps>('BloomDrawerBack'))
        : null;
  }
  return host;
}

interface Props extends ViewProps {
  open: boolean;
  onPress: () => void;
  reveal: SharedValue<number>;
  reducedMotion: boolean;
  onCommit: (open: boolean) => void;
  onClosed?: () => void;
}

/** Only mounted for a compact Android reveal. Ordinary Back handles older hosts and versions. */
export function DrawerBack({
  open,
  onPress,
  reveal,
  reducedMotion,
  onCommit,
  onClosed,
  ...view
}: Props) {
  const Native = nativeHost();
  if (!Native) return <Pressable {...view} onPress={onPress} />;
  return (
    <DrawerBackInput
      {...view}
      key={reducedMotion ? 'still' : 'animated'}
      Native={Native}
      open={open}
      reveal={reveal}
      reducedMotion={reducedMotion}
      onCommit={onCommit}
      onClosed={onClosed}
    />
  );
}

const skipClosed = () => () => {};

function DrawerBackInput({
  open,
  reveal,
  reducedMotion,
  onCommit,
  onClosed,
  Native,
  ...view
}: Omit<Props, 'onPress'> & {
  Native: ComponentType<NativeProps>;
}) {
  const covered = useSyncExternalStore(
    open ? subscribeActiveOverlays : skipClosed,
    hasActiveOverlays,
    hasActiveOverlays,
  );
  const [ack, setAck] = useState(0);
  const start = useSharedValue(1);
  // The native subscription survives opening. Deliver completion to the owner
  // of the current render, including when its controlled state has changed.
  const commitRef = useRef(onCommit);
  const closedRef = useRef(onClosed);
  useLayoutEffect(() => {
    commitRef.current = onCommit;
    closedRef.current = onClosed;
  }, [onCommit, onClosed]);
  const release = useCallback(() => closedRef.current?.(), []);
  const finish = useCallback(() => {
    commitRef.current(false);
    // A controlled shell may decline the close and keep this same window callback.
    setAck((count) => count + 1);
  }, []);
  const update = useEvent<BackInput>(
    (event) => {
      'worklet';
      if (event.phase === 'start') {
        cancelAnimation(reveal);
        start.value = reveal.value;
      } else if (event.phase === 'progress') {
        if (!reducedMotion) reveal.value = start.value * (1 - event.progress);
      } else {
        const committed = event.phase === 'commit';
        const target = committed ? 0 : 1;
        const distance = Math.abs(target - reveal.value);
        // Accept the native tap/Back immediately. A fresh request to re-open must
        // be able to interrupt the closing animation while its content is held.
        if (committed) runOnJS(finish)();
        if (reducedMotion || distance === 0) {
          reveal.value = target;
          if (committed) runOnJS(release)();
        } else {
          reveal.value = withTiming(
            target,
            { duration: DRAWER_MS * distance, easing: DRAWER_EASE },
            (done) => {
              if (done && committed) runOnJS(release)();
            },
          );
        }
      }
    },
    ['onDrawerBack'],
  );
  return (
    <Native
      {...view}
      ownsBack={open && !covered}
      acknowledgement={ack}
      onDrawerBack={update}
      accessible={open}
    />
  );
}
