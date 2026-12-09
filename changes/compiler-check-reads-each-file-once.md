---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- `bloom check`, `bloom build`, `bloom test` and the dev server's compiles read each file's stamp, each package's manifest and each directory's `.bloom` files once (`bloom_lang::freeze_files`), not once per compile: every compile stat-ed every file of a package laid out by folders again. A check takes at most two threads (each thread reads every imported module's signatures into its own caches, so more threads repeated that read). Gemies' cold check went from 22 s to 11 s (its modules from 13.8 s to 5.4 s), Mention's modules from about 28 s to 11 s, with a sixth of the CPU time.
