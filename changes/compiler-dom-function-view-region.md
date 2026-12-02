---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the DOM renderer, a function that returns a view (`filterRow(languages ?? [], selected:
  language) { … }`, or a view's own `func`), including one whose view may be nothing (`-> View?`),
  and reads `@State`, a prop or a derived value is a
  region drawn again when that value changes, as SwiftUI calls it again with the body. Before, it
  ran once: it drew what the state held then (nothing before a `.task` filled it) and never
  updated. A call that reads nothing reactive still runs once.
- On the DOM renderer, a function's constant view (`func caption() -> some View { Text("…") }`)
  is built at each call. Before, it was a module constant, one element that a second call moved
  away from the first place.
