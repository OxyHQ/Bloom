---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `.when(c) { v in … }`: `v` is the view the variant is on, so the variant's modifiers are checked
  as the chain's own. Their tokens are read (`v.opacity(.half)` no longer fails with B0212, and
  `v.frame(minHeight: "384")` reaches Kotlin as `Space._384`, not the string `"384"`), and a value
  a token parameter refuses outside a variant (`v.padding(4)`) is refused inside one too.
