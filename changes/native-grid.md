---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Grid(cells…)` on Kotlin, drawn as Bloom's `ResponsiveGrid`. Its cells sit in equal columns:
  as many as fit at `.minCellWidth` (320) and `.spacing` (16) apart, up to `.columns` (2) and the
  cell count, and at least one. With `.flow(.rows)`, cells fill rows that are as tall as their
  tallest cell (`.stretchItems()` draws each cell at that height). With `.flow(.columns)`, there is
  one stack per column. The cells may be a list (`Grid(xs.map { x in … })`), which the backend
  draws as a loop over it. Mention's `ContentSkeleton` uses it. The column count is held on the JVM
  to ResponsiveGrid's rule (`scripts/grid-columns-conformance.sh`).
