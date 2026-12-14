---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A `TextField`'s (and a `SecureField`'s) words typed and placeholder take the `.tracking()` they are given on the web: the browser's own
  rule for a field set its letter spacing back to `normal`, so a code box's `.tracking(.widest)` drew close-set.
