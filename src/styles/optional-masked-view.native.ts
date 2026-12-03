import type { ComponentType, ReactElement } from 'react';
import type { ViewProps } from 'react-native';

type NativeMask = ComponentType<ViewProps & { maskElement: ReactElement }>;

function loadMask(): NativeMask | undefined {
  try {
    const module = require('@react-native-masked-view/masked-view') as { default: NativeMask };
    return module.default;
  } catch {
    return undefined;
  }
}
export const OptionalMaskedView = loadMask();
