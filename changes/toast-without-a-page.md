---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `toast(…)` with no page to draw on (`bloom test`, a server's render) returns its key and draws nothing, instead of throwing into the code
  that told it.
