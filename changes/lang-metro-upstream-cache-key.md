---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Metro: a wrapped worker with no `getCacheKey` of its own is keyed by its file's content, as Metro
  keys such a transformer. NativeWind's `react-native-css` transformer exports only `transform`,
  so before this fix every bundle of an app that applies NativeWind before `withBloomLanguage`
  failed with "upstream(...).getCacheKey is not a function" (Mention's `bloom build android`).
