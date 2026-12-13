---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@Environment(\.accessibilityReduceMotion)` (SwiftUI's): whether the person asked the system for less motion, on the web (the
  page's `prefers-reduced-motion: reduce`, followed as it changes: the runtime's `$reduceMotion()`), Android (the system's
  animations off) and iOS (Reduce Motion). A view that moves on its own (a carousel's autoplay) holds still for it.
