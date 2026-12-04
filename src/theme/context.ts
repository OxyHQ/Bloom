import { createContext, type Context } from 'react';
import type { AppColorName } from './color-presets';
import type { Theme, ThemeMode } from './types';

export interface BloomThemeContextValue {
  theme: Theme;
  mode: ThemeMode;
  colorPreset: AppColorName;
  setMode: (mode: ThemeMode) => void;
  setColorPreset: (preset: AppColorName) => void;
  /**
   * Restore mode and color preset to the provider defaults
   * (`defaultMode` / `defaultColorPreset`) and clear the persisted entry.
   * Use this when signing out or otherwise resetting per-user state.
   */
  resetTheme: () => void;
}

declare global {
  var __oxy_so_bloom_theme_context__: Context<BloomThemeContextValue | null> | undefined;
}

/**
 * `BloomThemeContext` is a `globalThis`-guarded singleton so that every physical
 * copy of this module returns the SAME React context object.
 *
 * Why this is required: `package.json`'s `exports["./theme"]` ships a
 * `react-native` → `./src/...` condition alongside the `import` → `./lib/module/...`
 * and `require` → `./lib/commonjs/...` forks, so up to three physical copies of the
 * theme module can coexist in a single bundle. A bundler can resolve them through
 * DIFFERENT conditions across import paths — e.g. an app importing `@oxy.so/bloom/theme`
 * lands on the `src` copy while `@oxy.so/bloom/toast`'s `Toast.tsx` imports
 * `../theme/use-theme` relatively and lands on a different physical copy. With a plain
 * module-level `createContext(...)`, each copy creates its OWN context object: the
 * mounted `<BloomThemeProvider>` writes into context A while `useTheme`/`useBloomTheme`/
 * `Toast`/`Dialog` read context B, so `useContext` returns `null` and they throw
 * "must be used within a <BloomThemeProvider>" even when correctly wrapped. This is the
 * classic src-vs-lib dual-instance hazard. Anchoring the context on `globalThis` (keyed by the
 * `__oxy_so_bloom_theme_context__` property) collapses all copies onto one object. The
 * `??=` runs `createContext` at most once per process.
 */
export const BloomThemeContext: Context<BloomThemeContextValue | null> =
  (globalThis.__oxy_so_bloom_theme_context__ ??= createContext<BloomThemeContextValue | null>(
    null,
  ));
