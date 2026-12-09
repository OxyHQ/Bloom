---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Grid { … }.fixedColumns(n)`: exactly `n` equal columns across the grid's whole width, whatever the width and however many cells, so one or two cells keep their share and the rest of the row stays empty instead of stretching (a sidebar's three pinned tiles). The DOM draws `repeat(n, minmax(0, 1fr))` with `.spacing` between tracks and rows; Android's `Grid` takes `fixedColumns` and lays out `n` equal cells. Without it a grid stays responsive (`.columns`, `.minCellWidth`).
