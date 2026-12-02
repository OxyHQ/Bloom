---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `@Environment(\.safeAreaInsets)` and `@Environment(\.contentInsets)`
  (they were B0960): each is the runtime's getter, read `insets().bottom` where the body places it.
