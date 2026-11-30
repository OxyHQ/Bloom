---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An enum declared `Comparable` is ordered by its cases in the module's other files too:
  `sorted()`, `min()`, `max()` and `<` of it there reported "`Priority` is not `Comparable`". The
  module's interface names the conformance, so dropping it rechecks the files that sort it, and a
  same-named private enum of another file never lends its cases.
- `(a..<b).isEmpty` of a `Comparable` enum's cases is by their order, not by their values' JS
  order.
