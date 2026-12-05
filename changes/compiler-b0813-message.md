---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- B0813 for a package dependency named like a target points at both and, for a package on disk, says to
  name the dependency something else (its label is only for `dependencies:`).
