import { type ComponentType, useCallback, useLayoutEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, type NativeSyntheticEvent, type ViewProps } from 'react-native';
import Animated, { type SharedValue, useEvent } from 'react-native-reanimated';
import { getLensExpo } from '../lens/expo';

type MorphProps = ViewProps & {
  sourceTag: number;
  targetTag: number;
  expanded: boolean;
  dark: boolean;
  radius: number;
  originTint: string;
  sheetTint: string;
  onSheetProgress: (event: NativeSyntheticEvent<{ progress: number }>) => void;
  onSheetSettled: (event: NativeSyntheticEvent<{ expanded: boolean }>) => void;
  onSheetUnavailable: () => void;
  onSheetCaptured: () => void;
  backEnabled?: boolean;
  cancelBackToken?: number;
  onSheetBackRequest?: () => void;
};

let native: ComponentType<MorphProps> | null | undefined;
let interactiveBack = false;
export function getNativeGlassMorph() {
  const available =
    (Platform.OS === 'android' && Number(Platform.Version) >= 33) ||
    (Platform.OS === 'ios' && parseInt(String(Platform.Version), 10) >= 18);
  if (!available) return null;
  if (native !== undefined) return native;
  const expo = getLensExpo();
  try {
    const module = expo?.requireOptionalNativeModule?.('BloomGlassSheetMorph') as
      | { interactiveBack?: boolean }
      | undefined;
    interactiveBack = module?.interactiveBack === true;
    native =
      module && expo
        ? Animated.createAnimatedComponent(
            expo.requireNativeView<MorphProps>('BloomGlassSheetMorph'),
          )
        : null;
  } catch {
    native = null;
  }
  return native;
}

/** The glass engine owns the motion. Its exposure also drives the sheet's regular backdrop. */
export function NativeGlassMorph({
  progress,
  onSettled,
  onCovered,
  onRequestClose,
  ...props
}: Omit<MorphProps, 'onSheetProgress' | 'onSheetSettled' | 'onSheetCaptured'> & {
  progress: SharedValue<number>;
  onRequestClose: () => boolean;
  onSettled: (expanded: boolean) => void;
  onCovered?: (covered: boolean, owner: 'native' | 'surface') => void;
}) {
  const Native = getNativeGlassMorph();
  const [cancelBackToken, setCancelBackToken] = useState(0);
  const requestBack = useCallback(() => {
    if (!onRequestClose()) setCancelBackToken((token) => token + 1);
  }, [onRequestClose]);
  const observer = useRef(onCovered);
  observer.current = onCovered;
  const covered = useRef(false);
  const capture = useCallback(() => {
    if (covered.current) return;
    covered.current = true;
    observer.current?.(true, 'native');
  }, []);
  useLayoutEffect(
    () => () => {
      if (covered.current) observer.current?.(false, 'native');
    },
    [],
  );

  // Lens samples the same physical spring that paints the sheet. Keep its display-rate
  // backdrop updates on the UI thread, even when React is busy rendering new messages.
  const update = useEvent<NativeSyntheticEvent<{ progress: number }>>(
    (event) => {
      'worklet';
      progress.value = event.progress;
    },
    ['onSheetProgress'],
  );
  const settle = useCallback(
    (event: NativeSyntheticEvent<{ expanded: boolean }>) => {
      const expanded = event.nativeEvent.expanded;
      progress.value = expanded ? 1 : 0;
      onSettled(expanded);
    },
    [onSettled, progress],
  );
  return Native ? (
    <Native
      {...props}
      {...(Platform.OS === 'android' && interactiveBack
        ? { backEnabled: props.expanded, cancelBackToken, onSheetBackRequest: requestBack }
        : {})}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      onSheetCaptured={capture}
      onSheetProgress={update}
      onSheetSettled={settle}
    />
  ) : null;
}
