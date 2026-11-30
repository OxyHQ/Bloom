---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A test whose failed assertion prints a language tree reports that assertion: the palette a tree
  that reads no theme is drawn with (`NO_PALETTE`) is printed as itself, where Jest's diff read its
  throwing getters and reported "a tree that reads no theme painted from it (readsOf)" instead.
