---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '.frame(height: .window(share))'
---

- A height relative to the window: `.frame(height: .window(0.75))`, and as `minHeight:` and `maxHeight:` (SwiftUI's
  `containerRelativeFrame(.vertical)` of the window), a `Double` share from 0 to 1. The DOM draws CSS's dynamic viewport height
  (`75dvh`); Compose the window's height in dp (`LengthWindow`, the configuration's, given by the root before the first frame and
  followed as the window changes); SwiftUI the screen's height (`Tokens.Length.window`). A width, or a written share outside 0 to 1,
  is B0502.
