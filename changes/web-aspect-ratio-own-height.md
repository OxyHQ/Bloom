---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The web gives a view across its row with `.aspectRatio(r)` (`.frame(width: .full).aspectRatio(16 / 9)`) the height `r` makes
  it, a height of its own: a child filling its height (a card's picture) no longer makes it grow into the room of a taller
  sibling, so a card beside a taller one in a row (a film's card beside a video's with its author) keeps its picture at its
  ratio, with no empty band under it.
