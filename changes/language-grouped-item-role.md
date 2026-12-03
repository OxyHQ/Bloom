---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `GroupedSectionItem` takes `.role(…)`: a row that opens a page can say it is a `.link`
  (it was B0501, as the node listed no role). Bloom's `GroupedSectionItem` already reads
  `accessibilityRole`, so a pressed row is a `button` only when it names no role.
