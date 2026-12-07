---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime draws `StatBar`, `SplitBar`, `Sparkline` and `CappedChipRow`, as the Kotlin runtime and
  the React components do: a progressbar named by its label, an SVG trend line of the same monotone curve,
  and a wrapping row of pills held to `.lines` (two by default) whose hidden pills leave the flow and the
  accessibility tree behind a "+N" pill, re-fitted when the row resizes or its pills change.
