---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- SwiftUI's `.rotationEffect(.degrees(a))`, `.radians(r)`, `.zero` and `anchor:`: the language's
  `.rotation` in degrees (a token when written out as one: `.degrees(45)` is `"45"`) and the
  chain's `.anchor`. Kotlin draws `.rotation` and `.rotationEffect` now (`bloomRotation`, a turn
  of the draw layer about the anchor), where it drew neither; so does the DOM renderer (CSS's
  `rotate` and `transform-origin`).
