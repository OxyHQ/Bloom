---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Kotlin: a class's method overloaded by its labels, called from another of its methods without `self.` (`catchUp(from: a, to: b)`
  beside `catchUp()`), names the overload the checker picked (`catchUp_0_from_to`), as the `self.` call does. It was emitted
  under its written name, which no Kotlin member has ("Unresolved reference").
