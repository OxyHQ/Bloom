// A view's read of the preferred locale (`LocalizationHook.bloom`'s `useLocalization()`). The DOM draws the read as an
// observation (`observeLocalization` in `runtime.ts`: the view draws again when `Locale.prefer` changes it), so a call
// that reaches this file is a plain read, with no renderer behind it: no React, as nothing in the standard library's
// web path has one.

import { preferredLocale } from './runtime';

/** `useLocalization()`: the preferred locale's identifier. */
export function useLocaleIdentifier(): string {
  return preferredLocale();
}
