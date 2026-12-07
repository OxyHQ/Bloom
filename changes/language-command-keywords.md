---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.keywords(…)` of a `CommandItem` takes strings (the spec typed it as views, so `.keywords("add", "new")` failed to check).
