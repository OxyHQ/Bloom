// Chainable gesture-handler mock. Every builder method returns the same
// builder object so tests can construct gesture pipelines of any shape
// without exploding. We mirror the real API surface used by Bloom's
// BottomSheet (and the services BS we're consolidating). New methods can
// be added here without breaking existing tests.
//
// The event callbacks are RECORDED on `__handlers` and a composed gesture keeps
// its members on `__members`, so a suite can fire a real gesture callback with a
// real event payload instead of reaching into the component. That is the only way
// to test a policy that lives inside a gesture callback — e.g. which region of a
// toast row a tap landed in, which is measured against the row's CAPPED width.
//
// `enabled` and the activation offsets land on `__config` as they are set.
//
// The detector's web-only props (`touchAction`, `userSelect`,
// `enableContextMenu`) are copied onto `__config` of every gesture it is given,
// which is exactly what the real `GestureDetector` does (`propagateDetectorConfig`)
// before the web delegate reads them. So a suite asserts what the HANDLER will
// see — e.g. that a row in a scrolling list gets `touchAction: 'pan-y'` rather
// than RNGH's web default of `none` — without depending on JSX shape.
export type MockGesture = {
  __handlers: Record<string, ((event: never) => void) | undefined>;
  __members: MockGesture[];
  __config: Record<string, unknown>;
} & Record<string, (...args: never[]) => unknown>;

const gestureBuilder = (): MockGesture => {
  const handlers: MockGesture['__handlers'] = {};
  const record = (name: string) => (fn: (event: never) => void) => {
    handlers[name] = fn;
    return builder;
  };
  // Activation settings are recorded on `__config` too, so a suite can assert
  // which direction claims a touch and whether the gesture is live.
  const config = (name: string) => (value: unknown) => {
    builder.__config[name] = value;
    return builder;
  };
  const builder = {
    enabled: config('enabled'),
    blocksExternalGesture: config('blocksExternalGesture'),
    disallowInterruption: config('disallowInterruption'),
    shouldActivateOnStart: config('shouldActivateOnStart'),
    simultaneousWithExternalGesture: () => builder,
    withRef: () => builder,
    manualActivation: () => builder,
    activeOffsetY: config('activeOffsetY'),
    activeOffsetX: config('activeOffsetX'),
    failOffsetY: config('failOffsetY'),
    failOffsetX: config('failOffsetX'),
    // Tap tolerances — the tab bar widens both so a drifting finger still taps.
    maxDistance: config('maxDistance'),
    minDuration: config('minDuration'),
    minDistance: config('minDistance'),
    activateAfterLongPress: config('activateAfterLongPress'),
    runOnJS: () => builder,
    maxDuration: () => builder,
    // Tap count and pointer bounds — the image gallery distinguishes a
    // double-tap zoom from a two-finger pinch with these. A missing chain link
    // is not a degraded mock: the chain returns `undefined` and the suite dies
    // at import time, so the family reads as untestable rather than untested.
    numberOfTaps: () => builder,
    minPointers: () => builder,
    maxPointers: () => builder,
    onBegin: record('onBegin'),
    onStart: record('onStart'),
    onUpdate: record('onUpdate'),
    onChange: record('onChange'),
    onEnd: record('onEnd'),
    onFinalize: record('onFinalize'),
    onTouchesDown: record('onTouchesDown'),
    onTouchesMove: record('onTouchesMove'),
    onTouchesUp: record('onTouchesUp'),
    onTouchesCancelled: record('onTouchesCancelled'),
    __handlers: handlers,
    __members: [] as MockGesture[],
    __config: {} as Record<string, unknown>,
  } as unknown as MockGesture;
  return builder;
};

// A composed gesture is itself chainable, so return a builder too — one that
// keeps its members reachable.
const compose =
  () =>
  (...gestures: unknown[]): MockGesture => {
    const composed = gestureBuilder();
    composed.__members = gestures as MockGesture[];
    return composed;
  };

export const Gesture = {
  Pan: gestureBuilder,
  LongPress: gestureBuilder,
  Tap: gestureBuilder,
  Pinch: gestureBuilder,
  Native: gestureBuilder,
  Race: compose(),
  // The three composers differ only in ARBITRATION, which this mock does not
  // model — it records membership so a suite can assert what was composed, and
  // leaves which one wins to a device build.
  Exclusive: compose(),
  Simultaneous: compose(),
};

const DETECTOR_CONFIG_KEYS = ['touchAction', 'userSelect', 'enableContextMenu'] as const;

function gestureArray(gesture: MockGesture | undefined): MockGesture[] {
  if (gesture === undefined || gesture === null) return [];
  return gesture.__members?.length ? gesture.__members.flatMap(gestureArray) : [gesture];
}

export const GestureDetector = ({
  children,
  gesture,
  ...props
}: {
  children: React.ReactNode;
  gesture?: MockGesture;
  touchAction?: string;
  userSelect?: string;
  enableContextMenu?: boolean;
}) => {
  for (const key of DETECTOR_CONFIG_KEYS) {
    const value = props[key];
    if (value === undefined) continue;
    for (const member of gestureArray(gesture)) {
      if (member.__config) member.__config[key] = value;
    }
  }
  return children;
};

// GestureHandlerRootView passthrough — preserves children in render output
// so testing-library can still find them.
export const GestureHandlerRootView = ({ children }: { children: React.ReactNode }) => children;

// Type alias used by withRef<GestureType>() — value not needed at runtime.
export type GestureType = unknown;

// Gesture Handler 3 hooks. A hook gesture records its config's callbacks on
// `__handlers` and the rest on `__config`, in the same shape as a builder, so a
// suite fires `onUpdate` / `onDeactivate` with a real payload the same way.
const CALLBACKS = new Set([
  'onBegin',
  'onActivate',
  'onUpdate',
  'onDeactivate',
  'onFinalize',
  'onTouchesDown',
  'onTouchesMove',
  'onTouchesUp',
  'onTouchesCancel',
]);
const hookGesture = (config: Record<string, unknown>): MockGesture => {
  const gesture = gestureBuilder();
  for (const [key, value] of Object.entries(config)) {
    if (CALLBACKS.has(key)) gesture.__handlers[key] = value as (event: never) => void;
    else gesture.__config[key] = value;
  }
  return gesture;
};
export const usePanGesture = hookGesture;
export const useTapGesture = hookGesture;
export const useLongPressGesture = hookGesture;
export const usePinchGesture = hookGesture;
export const useNativeGesture = hookGesture;
// Manual activation: what a gesture's own callbacks decided, by handler tag, in
// order, so a suite asserts which touches a manually activated drag took.
export const GestureStateManager = {
  __calls: [] as Array<{ action: 'activate' | 'fail' | 'deactivate'; handlerTag: number }>,
  activate(handlerTag: number) {
    GestureStateManager.__calls.push({ action: 'activate', handlerTag });
  },
  fail(handlerTag: number) {
    GestureStateManager.__calls.push({ action: 'fail', handlerTag });
  },
  deactivate(handlerTag: number) {
    GestureStateManager.__calls.push({ action: 'deactivate', handlerTag });
  },
};
const composeHook = (...gestures: unknown[]): MockGesture => compose()(...gestures);
export const useCompetingGestures = composeHook;
export const useExclusiveGestures = composeHook;
export const useSimultaneousGestures = composeHook;
