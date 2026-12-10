---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- SwiftUI: `ForEach(xs) { x in … }` over values that are not `Identifiable` (an enum's cases) compiles, keyed by the
  row's `.id(…)` or by position as a builder's `for` is, and `Label(text, icon:)` is drawn (the glyph and the text,
  `xs` apart). Bloom's Demo builds for iOS.
