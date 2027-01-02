import { IS_WEB } from '../styles/platform';
import {
  type ComponentType,
  type ReactElement,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
} from 'react';
import * as ReactNative from 'react-native';
import Animated, {
  executeOnUIRuntimeSync,
  runOnJS,
  useEvent,
  useHandler,
} from 'react-native-reanimated';

import { OverlayLayerContext } from './context';
import { hasActiveOverlays, isTopmostOverlayLayer, subscribeActiveOverlays } from './stack';

type Edge = 'left' | 'right';
type Frame = { phase: 'start' | 'progress' | 'cancel' | 'commit'; progress: number; edge: Edge };
interface Options {
  enabled: boolean;
  /** Only an in-flow drawer yields to every portaled surface in the app window. */
  inFlow?: boolean;
  onStart?: (edge: Edge) => void;
  onProgress: (progress: number) => void;
  onCancel: () => void;
  onCommit: () => void;
}
interface NativeProps extends ReactNative.ViewProps {
  ownsBack: boolean;
  onBloomOverlayBack: (frame: Frame) => void;
}

const NAME = 'BloomPredictiveOverlayBack';
let host: ComponentType<NativeProps> | null | undefined;
function loadHost() {
  if (ReactNative.Platform.OS !== 'android') return null;
  if (host === undefined) {
    // Old binaries, Android < 14 and builds without predictive back keep their
    // existing BackHandler / Modal.onRequestClose path.
    let supported: boolean;
    try {
      supported = Boolean(ReactNative.UIManager?.getViewManagerConfig?.(NAME));
    } catch {
      // Some older UIManager implementations throw for an unknown manager.
      supported = false;
    }
    if (!supported) {
      host = null;
      return null;
    }
    const view = ReactNative.requireNativeComponent<NativeProps>(NAME);
    host = Animated.createAnimatedComponent(view as never) as unknown as ComponentType<NativeProps>;
  }
  return host;
}

export const isPredictiveOverlayBackAvailable = () => loadHost() !== null;

/**
 * Render the returned node inside the surface, including inside an RN Modal.
 * Start, progress and cancellation run as worklets, only a commit crosses to JS.
 * Keep the ordinary back handler for installations without this native view.
 */
export function usePredictiveOverlayBack(options: Options): ReactElement | null {
  const Host = options.enabled ? loadHost() : null;
  return Host ? <OverlayBackGesture {...options} Host={Host} /> : null;
}

function OverlayBackGesture({
  Host,
  inFlow,
  onStart,
  onProgress,
  onCancel,
  onCommit,
}: Options & { Host: ComponentType<NativeProps> }) {
  // Resolve the layer here, at the mount point in the portal or dialog, even
  // when the caller created this element outside the portal.
  const layer = useContext(OverlayLayerContext);
  const eligible = useCallback(
    () => (inFlow ? !hasActiveOverlays() : !layer || isTopmostOverlayLayer(layer)),
    [inFlow, layer],
  );
  const ownsBack = useSyncExternalStore(subscribeActiveOverlays, eligible);
  const latest = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    latest.current = () => {
      // A confirm dialog may have opened since Android dispatched the event.
      if (eligible()) onCommit();
      else executeOnUIRuntimeSync(onCancel)();
    };
    return () => {
      latest.current = null;
    };
  }, [eligible, onCommit, onCancel]);
  const commit = useCallback(() => latest.current?.(), []);

  const handle = (frame: Frame) => {
    'worklet';
    switch (frame.phase) {
      case 'start':
        onStart?.(frame.edge);
        onProgress(frame.progress);
        break;
      case 'progress':
        onProgress(frame.progress);
        break;
      case 'cancel':
        onCancel();
        break;
      case 'commit':
        runOnJS(commit)();
        break;
    }
  };
  const { doDependenciesDiffer } = useHandler(
    { onBloomOverlayBack: handle },
    IS_WEB ? [handle] : undefined,
  );
  const onBack = useEvent<Frame>(handle, ['onBloomOverlayBack'], doDependenciesDiffer);
  return (
    <Host
      collapsable={false}
      accessible={false}
      pointerEvents="none"
      style={{ position: 'absolute', width: 0, height: 0 }}
      ownsBack={ownsBack}
      onBloomOverlayBack={onBack}
    />
  );
}
