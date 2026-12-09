---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- On the DOM a value `.environment(key, value)` computes is computed once for everything under it, and again only when what it reads changes, as SwiftUI's environment holds one: it was computed again at every read, so a value that holds views built new ones for each reader.
