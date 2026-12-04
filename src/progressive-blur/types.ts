/**
 * Ported from expo-glass-tabs v0.1.1 — src/progressive-blur.tsx
 * (MIT © 2026 David Mokos).
 *
 * Shared prop contract for both forks. It lives in its own module so the web
 * fork can declare it without importing the native entry (`./index` resolves to
 * `index.web.tsx` itself on a web-platform Metro build), and so `TabBarBase`
 * can type its injected `Blur` component without importing either fork.
 */
import type { BlurViewProps } from 'expo-blur';
import type { ViewProps } from 'react-native';

export type ProgressiveBlurProps = ViewProps & {
  /** Android source enclosing the content behind this band. Render the band as its sibling. */
  blurTarget?: BlurViewProps['blurTarget'];
  /** Strength at the anchored edge, on Expo's 0–100 scale. */
  intensity?: number;
  /** Which edge the blur is anchored to (strongest there, fading away). */
  direction?: 'top' | 'bottom';
};
