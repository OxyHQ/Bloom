---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- `bloom check` and `bloomc build` run their files on one thread pool for the life of the process, instead of fresh threads per pass. Each worker's caches (TS files, module signatures) carry over from the interface pass to the compile pass. On Mention's 264-file corpus at 16 jobs, a cold check went from 4.5 s to 3.5 s (same diagnostics).
