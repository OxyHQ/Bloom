import type { ComponentType } from 'react';
import type { ViewProps } from 'react-native';

/** Native material supplied by UIKit to both Bloom Surface and .bloom glass groups. */
interface AppleLens {
  GlassView: ComponentType<
    ViewProps & {
      glassEffectStyle?: 'regular' | 'clear';
      tintColor?: string;
      isInteractive?: boolean;
      colorScheme?: 'light' | 'dark';
    }
  >;
  GlassContainer?: ComponentType<ViewProps & { spacing?: number }>;
}

let resolved: AppleLens | null | undefined;

export function getAppleLens(): AppleLens | null {
  if (resolved !== undefined) return resolved;
  try {
    const native = require('expo-glass-effect') as AppleLens & {
      isLiquidGlassAvailable(): boolean;
    };
    resolved = native.isLiquidGlassAvailable() ? native : null;
  } catch {
    // Older Expo binaries may lack the effect even on an iOS 26 device.
    resolved = null;
  }
  return resolved;
}
