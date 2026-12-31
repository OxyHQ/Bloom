---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- When several views resize together on the web, Bloom measures their final layout before animating any of them. A shrinking action and its expanding neighbour now meet without leaving a gap or jumping at the end.
