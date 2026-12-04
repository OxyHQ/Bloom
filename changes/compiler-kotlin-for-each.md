---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The Kotlin backend draws `ForEach(items) { item in … }` in a view builder as the `for` loop the
  checker lowers it to; before, it reported `this expression as a view is not supported`.
