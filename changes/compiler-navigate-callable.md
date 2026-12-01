---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- `navigate(…)()` checks as a call that gives nothing (`Unit`). Arguments to it are B0207, and as a
  builder line it is B0201 instead of passing as a view.
