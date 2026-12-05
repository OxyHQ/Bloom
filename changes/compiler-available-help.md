---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A use of a deprecated or unavailable declaration (B0951, B0952) that names no replacement now carries a help line too: stop using it, or write what its `@available` message points to.
