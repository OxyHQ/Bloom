---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- A node's render memo holds the context it was drawn in, not a copy of each field it is compared
  on: three fields instead of nine for each node on its first render. That is every node of a
  list row that remounts, as FlashList's rows do during a fling.
