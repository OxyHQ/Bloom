---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.navigationBarBackButtonHidden(_ hidden: Bool = true)` (SwiftUI's name) hides a screen's or a
  header's Back button, as `.onBack(null)` does in TS; `false` leaves it. It is how Bloom code says
  "no Back", since its `none` is TS's `undefined` (the navigator's Back).
