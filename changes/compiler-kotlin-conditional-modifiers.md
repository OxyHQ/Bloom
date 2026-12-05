---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The Kotlin backend applies a modifier chain on a conditional view to each branch
  (`(c ? Text(a) : Text(b)).font(.headline)`); before, it wrote the chain as Kotlin calls on the
  conditional, which does not compile.
