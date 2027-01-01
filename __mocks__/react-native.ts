import React from 'react';

/**
 * Whether a text is inside another, as React Native's `Text` provides it to what
 * it draws: an app's base-face Text (`@oxy.so/app-preset`'s `metro/base-font`)
 * reads it to leave a nested text its parent's family.
 */
export const unstable_TextAncestorContext = React.createContext(false);

/** A host stand-in; `provides`, when given, is a context it sets to true for its children. */
const createComponent = (name: string, provides?: React.Context<boolean>) => {
  const Component = React.forwardRef((props: Record<string, unknown>, ref: unknown) => {
    const {
      children,
      testID,
      accessibilityLabel,
      accessibilityHint,
      accessibilityRole,
      accessibilityState,
      style,
      onPress,
      onPressIn,
      onPressOut,
      disabled,
      hitSlop,
      ...rest
    } = props;
    const elementProps: Record<string, unknown> = {
      ref,
      ...rest,
    };
    if (testID) elementProps.testID = testID;
    if (accessibilityLabel) elementProps.accessibilityLabel = accessibilityLabel;
    if (accessibilityHint) elementProps.accessibilityHint = accessibilityHint;
    if (accessibilityRole) elementProps.accessibilityRole = accessibilityRole;
    if (accessibilityState) elementProps.accessibilityState = accessibilityState;
    if (disabled != null) elementProps.disabled = disabled;
    // Forwarded rather than swallowed: a touch target smaller than the 44pt
    // floor is a real accessibility defect, `hitSlop` is how a control clears
    // it, and a mock that drops the prop makes that unassertable — the control
    // renders correctly and measures nothing.
    if (hitSlop !== undefined) elementProps.hitSlop = hitSlop;
    if (onPress) elementProps.onPress = disabled ? undefined : onPress;
    if (style !== undefined) elementProps.style = style;

    const host = React.createElement(name, elementProps, children as React.ReactNode);
    return provides ? React.createElement(provides.Provider, { value: true }, host) : host;
  });
  Component.displayName = name;
  return Component;
};

export const View = createComponent('View');
export const Text = createComponent('Text', unstable_TextAncestorContext);
export const Image = createComponent('Image') as ReturnType<typeof createComponent> & {
  getSize: (uri: string, success?: (width: number, height: number) => void) => void;
  getSizeWithHeaders: (
    uri: string,
    headers: Record<string, string>,
    success?: (width: number, height: number) => void,
  ) => void;
};
// Deliberately never calls back: nothing in this environment can know an
// image's intrinsic size, and inventing one would make a suite assert a layout
// that only the mock produces. Callers must stay correct while the size is
// still unknown, which is the state this models.
Image.getSize = () => {};
Image.getSizeWithHeaders = () => {};
export const Pressable = createComponent('Pressable');
export const TouchableOpacity = createComponent('TouchableOpacity');
export const TextInput = createComponent('TextInput');
export const Modal = createComponent('Modal');
export const StatusBar = createComponent('StatusBar');
export const ActivityIndicator = createComponent('ActivityIndicator');
// Its absence is not a missing convenience — an undefined element type makes
// the WHOLE subtree fail to render ("Element type is invalid"), so every family
// composing one was untestable rather than partly tested.
export const KeyboardAvoidingView = createComponent('KeyboardAvoidingView');

export const PanResponder = {
  create: (config: Record<string, unknown>) => ({
    panHandlers: {},
    _config: config,
  }),
};
const ScrollViewContext = React.createContext<{ horizontal: boolean } | null>(null);
export const ScrollView = Object.assign(
  React.forwardRef((props: Record<string, unknown>, ref: unknown) =>
    React.createElement(
      ScrollViewContext.Provider,
      { value: { horizontal: Boolean(props.horizontal) } },
      React.createElement('ScrollView', { ref, ...props }),
    ),
  ),
  { Context: ScrollViewContext },
);

export const FlatList = React.forwardRef((props: Record<string, unknown>, ref: unknown) => {
  const data = Array.isArray(props.data) ? (props.data as unknown[]) : [];
  const renderItem = props.renderItem as
    | ((info: { item: unknown; index: number }) => React.ReactNode)
    | undefined;
  const keyExtractor = props.keyExtractor as ((item: unknown, index: number) => string) | undefined;
  const renderSlot = (slot: unknown): React.ReactNode => {
    if (!slot) return null;
    if (React.isValidElement(slot)) return slot;
    if (typeof slot === 'function') return (slot as () => React.ReactNode)();
    return null;
  };
  const rows =
    data.length === 0
      ? renderSlot(props.ListEmptyComponent)
      : data.map((item, index) =>
          React.createElement(
            'FlatListItem',
            { key: keyExtractor ? keyExtractor(item, index) : String(index) },
            renderItem ? renderItem({ item, index }) : null,
          ),
        );
  return React.createElement(
    'FlatList',
    { ref, testID: props.testID },
    renderSlot(props.ListHeaderComponent),
    rows,
    renderSlot(props.ListFooterComponent),
  );
});

export const Animated = {
  View: createComponent('Animated.View'),
  Text: createComponent('Animated.Text'),
  ScrollView: React.forwardRef((props: Record<string, unknown>, ref: unknown) => {
    return React.createElement(
      'Animated.ScrollView',
      { ref, ...props },
      props.children as React.ReactNode,
    );
  }),
  Value: class AnimatedValue {
    _value: number;
    constructor(val: number) {
      this._value = val;
    }
    setValue(val: number) {
      this._value = val;
    }
    stopAnimation(cb?: (value: number) => void) {
      cb?.(this._value);
    }
    interpolate(_config: Record<string, unknown>) {
      // Return a stand-in animated node; tests only assert structure, not
      // interpolated output.
      return new AnimatedValue(this._value);
    }
  },
  spring: (_val: unknown, _config: Record<string, unknown>) => ({
    start: (cb?: () => void) => cb?.(),
    stop: () => {},
  }),
  timing: (_val: unknown, _config: Record<string, unknown>) => ({
    start: (cb?: () => void) => cb?.(),
    stop: () => {},
  }),
  loop: (_animation: { start: (cb?: () => void) => void; stop?: () => void }) => ({
    start: (cb?: () => void) => cb?.(),
    stop: () => {},
  }),
  sequence: (_animations: unknown[]) => ({
    start: (cb?: () => void) => cb?.(),
    stop: () => {},
  }),
  parallel: (_animations: unknown[]) => ({
    start: (cb?: () => void) => cb?.(),
    stop: () => {},
  }),
  multiply: (a: unknown, _b: unknown) => a,
  add: (a: unknown, _b: unknown) => a,
  createAnimatedComponent: (comp: unknown) => comp,
};

const dimensionValues = {
  window: { width: 375, height: 812 },
  screen: { width: 375, height: 812 },
};

const identityEasing = (t: number) => t;
export const Easing = {
  linear: identityEasing,
  ease: identityEasing,
  bezier: (_x1: number, _y1: number, _x2: number, _y2: number) => identityEasing,
  in: (e: (t: number) => number) => e,
  out: (e: (t: number) => number) => e,
  inOut: (e: (t: number) => number) => e,
};

export const Dimensions = {
  get: (dim: 'window' | 'screen') => ({ ...dimensionValues[dim] }),
  addEventListener: (
    _event: string,
    handler: (event: {
      window: { width: number; height: number };
      screen: { width: number; height: number };
    }) => void,
  ) => {
    return {
      remove: jest.fn(),
    };
  },
};

export const useWindowDimensions = () => ({ ...dimensionValues.window, scale: 1, fontScale: 1 });

// Match RN: nested arrays merge in order; falsy/non-object entries disappear.
function flattenStyle(style: unknown): Record<string, unknown> | undefined {
  if (!style || typeof style !== 'object') return undefined;
  if (!Array.isArray(style)) return style as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const entry of style) Object.assign(result, flattenStyle(entry));
  return result;
}

export const StyleSheet = {
  create: <T extends Record<string, unknown>>(styles: T): T => styles,
  absoluteFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0 },
  // No `absoluteFillObject`: RN 0.85 removed it, and a mock that still offered
  // it kept a zero-height settings modal green (`absolute-fill-object.test.ts`).
  flatten: flattenStyle,
  hairlineWidth: 1,
};

// Direction is process-wide on native; a suite flips `isRTL` to render the
// mirrored layout and restores it afterwards.
export const I18nManager = {
  isRTL: false,
  doLeftAndRightSwapInRTL: true,
  allowRTL: (_allow: boolean) => {},
  forceRTL: (_force: boolean) => {},
  swapLeftAndRightInRTL: (_swap: boolean) => {},
  getConstants: () => ({
    isRTL: I18nManager.isRTL,
    doLeftAndRightSwapInRTL: true,
    localeIdentifier: 'en_US',
  }),
};

export const PixelRatio = {
  get: () => 1,
  getFontScale: () => 1,
  getPixelSizeForLayoutSize: (size: number) => size,
  roundToNearestPixel: (size: number) => size,
};

type PlatformOS = 'ios' | 'android' | 'web' | 'windows' | 'macos';

export const Platform: {
  OS: PlatformOS;
  select: (obj: Record<string, unknown>) => unknown;
  Version: number;
} = {
  OS: 'ios',
  select: (obj: Record<string, unknown>) => {
    const os = Platform.OS;
    if (os in obj) return obj[os];
    if (os === 'web' && 'web' in obj) return obj.web;
    return obj.default ?? obj.native;
  },
  Version: 17,
};

export const useColorScheme = () => 'light' as const;

export const Appearance = {
  getColorScheme: () => 'light' as 'light' | 'dark' | null,
  setColorScheme: (_scheme: 'light' | 'dark' | 'system') => {},
  addChangeListener: (
    _listener: (preferences: { colorScheme: 'light' | 'dark' | null }) => void,
  ) => ({
    remove: jest.fn(),
  }),
};

// `AppState` is consulted by the toast engine to pause/resume auto-close timers
// when the app (or browser tab) is backgrounded. `isAvailable` mirrors the real
// module's flag — the engine guards on it because RN-Web reports it false during
// prerender/SSR.
export const AppState: {
  currentState: 'active' | 'background' | 'inactive';
  isAvailable: boolean;
  addEventListener: (
    event: string,
    handler: (state: 'active' | 'background' | 'inactive') => void,
  ) => { remove: () => void };
} = {
  currentState: 'active',
  isAvailable: true,
  addEventListener: (
    _event: string,
    _handler: (state: 'active' | 'background' | 'inactive') => void,
  ) => ({
    remove: jest.fn(),
  }),
};

export const AccessibilityInfo = {
  isReduceMotionEnabled: () => Promise.resolve(false),
  addEventListener: (_event: string, _handler: (value: boolean) => void) => ({
    remove: jest.fn(),
  }),
  announceForAccessibility: (_message: string) => {},
  setAccessibilityFocus: jest.fn((_reactTag: number) => {}),
  sendAccessibilityEvent: jest.fn((_view: unknown, _eventType: string) => {}),
};

/**
 * Enough of `findNodeHandle` for the screen-reader focus hooks to run.
 *
 * Without it they threw the moment a timer advanced with a surface open — which
 * no suite did, so the whole path was unreachable and green.
 */
export const findNodeHandle = jest.fn((instance: unknown): number | null =>
  instance == null ? null : 1,
);

export const Linking = {
  openURL: jest.fn((_url: string) => Promise.resolve()),
  canOpenURL: jest.fn((_url: string) => Promise.resolve(true)),
  addEventListener: (_event: string, _handler: (event: { url: string }) => void) => ({
    remove: jest.fn(),
  }),
  getInitialURL: () => Promise.resolve(null),
};

export const Share = {
  sharedAction: 'sharedAction' as const,
  dismissedAction: 'dismissedAction' as const,
  share: jest.fn((_content: Record<string, unknown>) =>
    Promise.resolve({ action: 'sharedAction' as const }),
  ),
};

export const Keyboard = {
  addListener: jest.fn((_name: string, _listener: () => void) => ({ remove: jest.fn() })),
  dismiss: jest.fn(),
};

// Present so suites can observe hardware-back registration (`OverlayRoot`'s
// `onRequestClose`); each suite that presses back installs its own listener list.
export const BackHandler = {
  addEventListener: jest.fn((_event: string, _handler: () => boolean | null | undefined) => ({
    remove: jest.fn(),
  })),
};

// Use the actual web color normalizer, including ARGB alpha, for SVG stop tests.
export const processColor: typeof import('react-native')['processColor'] =
  require('react-native-web/dist/cjs/exports/processColor');
