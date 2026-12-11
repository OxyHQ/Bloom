---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the web a `Picker` whose options are written in a `for` over the screen's data (`Picker($status) { for o in options { Option(o.value,
  o.label) } }`) shows the chosen one and lists them, and follows the list when it changes, under a `.disabled(…)` too: it read only the
  options written out one by one, so its pill stayed empty and its list had nothing to choose.
