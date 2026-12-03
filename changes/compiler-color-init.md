---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Color(hex: "#8b5cf6")` and SwiftUI's `Color(red:green:blue:opacity:)`: an app's own colour
  wherever a colour goes, on the TypeScript backend, the DOM renderer and Kotlin (Compose's
  `Color`). Written out it is a constant, and a hex that is none or a channel outside 0 to 1 is
  B0502. A `Color` property is `InkToken` in TypeScript and Compose's `Color` in Kotlin.
