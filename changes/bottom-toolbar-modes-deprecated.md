---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Deprecated
---

- `.replacesBottomBar(…)`: a warning (B0951) that says what to write. It is lowered before checking onto the new form, the same
  for the DOM, Kotlin and SwiftUI: beside a screen's own bar it is that bar's `tabs` (`()` or `(true)`: nothing, the bar takes the
  tabs' place; `(false)`: `{ tabs: true }`; `(v)`: `{ tabs: !(v) }`); with no own bar `()` is `.bottomToolbar(.hidden)`, `(false)`
  nothing and `(v)` `.bottomToolbar(v ? .hidden : .tabs)`. It is removed once the apps have moved.
