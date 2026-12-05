// A view's read of the preferred locale (`LocalizationHook.bloom`'s `useLocalization()`):
// React's external-store subscription. Apart from `runtime.ts`, which imports no React, so a
// library that draws no view runs without it.

import { useSyncExternalStore } from 'react';

import { preferredLocale, subscribeLocale } from './runtime';

/** `useLocalization()`: the preferred locale, re-read by the view when it changes. */
export function useLocaleIdentifier(): string {
  return useSyncExternalStore(subscribeLocale, preferredLocale, preferredLocale);
}
