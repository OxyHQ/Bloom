---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- The web renderer now accepts `.truncation` on `Text` and `RawText`. A single line can keep its start, its end or both, or clip at its edge without an ellipsis. This restores web builds of `TVShell` with the compact rail.
