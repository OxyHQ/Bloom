---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- `bloom check`'s summary now says how many files it skipped because they are unchanged since the
  last check: `checked 1 of 8 files (7 unchanged since the last check)`. A cached run used to
  read "checked 0 of 8 files", as if nothing had been looked at.
