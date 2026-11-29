---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- A module's file list is walked once and reused while no directory in it changes. Before, every file's compile walked the package tree again, up to four times.
- On Mention's PostItem in `bloom lsp`, an edit's diagnostics went from 194 to 89 ms and completion from 242 to 121 ms. A cold `bloom check` of the 264-file corpus went from 3.5 s to 2.7 s.
- `BLOOM_PHASES=1` prints each compile's parse, module-resolution and check times to stderr.
