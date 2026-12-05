---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `TopToolbar(view).presentation(.content)`: the top toolbar is the app's own view across the row (a drawer's logo, title and row of buttons), with no capsule, no title and no islands. The room it measures is the band the screen's content starts below, and the content scrolls behind it; with `.scrollEdge(.softToolbar)` (or `none`, `soft`) it fades over 56 dp. Kotlin and the DOM.
- `.bottomToolbar(view, { placement: "overlay", scrollEdge: "softToolbar" })` fades the content over 56 dp from the bar's top edge into the bar (the top's fade turned over); a screen whose top toolbar says `.scrollEdge(.softToolbar)` gives a foot that names no edge the same fade. Kotlin.
