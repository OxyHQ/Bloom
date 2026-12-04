import { useLayoutEffect, useState } from 'react';
import { findNodeHandle, Platform } from 'react-native';
import type { useScreenChromeBackdrop } from '../blur/blur-target';

export type ScreenLensTarget = ReturnType<typeof useScreenChromeBackdrop>;

/** Resolve only a screen-owned sibling after React has committed the native view. */
export function useSiblingLensTargetId(target: ScreenLensTarget): number | undefined {
  const [tag, setTag] = useState<number>();
  useLayoutEffect(() => {
    setTag(
      Platform.OS === 'android' && target?.current != null
        ? (findNodeHandle(target.current) ?? undefined)
        : undefined,
    );
  }, [target]);
  return tag;
}
