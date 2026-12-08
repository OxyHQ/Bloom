---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM renderer draws `Grid` (Kotlin's `ResponsiveGrid`): equal columns, as many as fit at least `.minCellWidth` (320) wide and
  `.spacing` (16) apart, at most `.columns` (2) and never more than it has cells, one full-width column on a narrower window, and
  `.stretchItems()` drawing each cell at its row's height. `.flow(.columns)` is still B0960 there.
- A button's `.stopPropagation()` on the DOM: its click never reaches a pressable around it (a row's `.onPress`), with or without a
  press of its own.
