---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer (`/dom`) reads `@Environment(\.safeAreaInsets)` and `@Environment(\.contentInsets)`:
  `safeAreaInsets()` and `contentInsets()`, getters of the std's `EdgeInsets`, the same object
  while the insets hold. The safe area is read as react-native-safe-area-context's web provider
  reads it (a hidden fixed element padded by `env(safe-area-inset-*)`, whole pixels, again on a
  resize), so both renderers agree. `contentInsets()` is the safe area outside a screen and,
  inside one, the larger of it and the chrome the screen provides (`screenInsets`, top and
  bottom).
