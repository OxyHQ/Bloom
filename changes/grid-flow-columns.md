---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `Grid(…).flow(.columns)` on the DOM (`m$flow`, `grid-columns.ts`): one stack per column, each taking every `columns`-th cell,
  top-aligned and `spacing` apart, as Android draws it. CSS still chooses the columns (`auto-fit` over `.minCellWidth`, at most
  `.columns`); each cell is placed in its column and spans its height in 1px rows (`dense`), written when sizes are known, before the
  frame is painted. Before, the DOM renderer did not draw it (B0960).
