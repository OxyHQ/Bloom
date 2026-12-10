---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- SwiftUI: a file route's optional parameter (`case agents(id: String?)`) is read and written (a segment only when it
  holds a value), a route's readers compile (`params[…].map({ … })` in a `guard`), and `.role(…)` takes `.alert`,
  `.tab`, `.tablist`, `.radio`, `.option`, `.checkbox`, `.switch`, `.progressbar` and a role chosen as the view draws
  (`.role(openable ? .button : .none)`, the runtime's `bloomRole`).
