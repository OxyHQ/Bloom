import type { ComponentType, ReactElement } from 'react';
import { UIManager, type ViewProps } from 'react-native';

type NativeMask = ComponentType<ViewProps & { maskElement: ReactElement }>;

function loadMask(): NativeMask | undefined {
  try {
    // A workspace can resolve the JS peer even when this binary predates it.
    // requireNativeComponent alone defers that failure until the first mount.
    if (!UIManager?.hasViewManagerConfig?.('RNCMaskedView')) return undefined;
    const module = require('@react-native-masked-view/masked-view') as { default: NativeMask };
    return module.default;
  } catch {
    return undefined;
  }
}
export const OptionalMaskedView = loadMask();
