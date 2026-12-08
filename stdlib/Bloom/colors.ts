// `ColorPresets.bloom`'s: Bloom's colour presets by name, from the theme's own registry (`@oxy.so/bloom/theme`). The DOM build reads the DOM runtime's (`theme.ts`) instead, which is
// the same registry bundled in the paint engine.
import { APP_COLOR_NAMES, HANDLE_COLOR_NAMES, PREMIUM_COLOR_NAMES } from '@oxy.so/bloom/theme';

export const colorPresetNames = (): string[] => [...APP_COLOR_NAMES];

export const handleColorPresetNames = (): string[] => [...HANDLE_COLOR_NAMES];

export const premiumColorPresetNames = (): string[] => [...PREMIUM_COLOR_NAMES];

export const colorPresetNamed = (name: string): string | undefined =>
  (APP_COLOR_NAMES as readonly string[]).includes(name) ? name : undefined;
