---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
opt-in: "`for x in xs where condition` in a function, on iOS"
---

- iOS: `for x in xs where condition` keeps its condition (Swift's own `where`): the SwiftUI backend dropped it and ran the body for
  every element, so the standard library's `HTMLElement.attribute(name)` answered the first attribute whatever its name.
