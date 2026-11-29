---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- `bloom check` reads each imported `.bloom` module's signatures once.
  - Before, it read them again for each directory that imported the module, because `a/../b.bloom` and `b.bloom` were separate cache keys. A read inside an import cycle (the stdlib's modules import one another) was never cached either.
  - On Mention's 264-file written corpus, in a release build: a cold check went from 31 s to about 5 s, and 43 s to 14 s on one job. The diagnostics are the same.
