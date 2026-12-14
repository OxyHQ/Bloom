---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the web a `Grid`'s cell is never wider than its track: a grid item's least width was its content's, so a card whose one-line
  title is long pushed its column, and the grid, past a phone's window. Its columns now always fit.
