---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM renderer draws `Field` (was B0960) and its `.description`, `.error`, `.required`,
  `.disabled` and `.multiple`; a `.disabled()` above a field reaches it, and stops there, as on the
  React path.
