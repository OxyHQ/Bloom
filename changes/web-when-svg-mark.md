---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- `.when(.dark) { v in v.foregroundStyle(…) }` (and every other variant) on an SVG mark (`SVGIcon`) is set on the mark itself, not on a box around it, so it outranks the mark's own `.foregroundStyle(…)`: a mark with a base colour takes its dark colour.
