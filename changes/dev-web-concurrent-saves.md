---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- `bloom dev web` picks up edits made while a build runs. After a compile error, fixing the
  broken file also applies the other edits from the same save.
