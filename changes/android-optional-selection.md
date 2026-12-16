---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
opt-in: "`Binding(get: optional, set: { value in … })`, a `Picker` over a `String?`"
---

- Android: a selection that may be empty, `Picker(Binding(get: selected, set: { code in onSelect(code) }))` with `selected` a
  `String?`, compiles: the checker types its setter's value as the chosen `String` (SwiftUI's optional selection), and Kotlin read
  the two lambdas as one `Binding<String?>` and refused the setter's call (a type mismatch). The runtime's `optionalBinding` is that
  binding, its setter handed only a chosen value; `Picker($country)` over a `String?` state and a binding that is never `none` are as
  they were.
