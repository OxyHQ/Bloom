---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `EdgeScrim(edge)` is checked: one positional `scrimEdge` token (`.top`, `.bottom`) or a value of
  the set (B0207 for a label, B0502 for another token, B0503 for another count), and `.color(…)`
  takes a colour token there, where a badge's `.color` takes an accent tone. Its height is a named
  Double through `.frame(height:)` (`let scrimHeight: Double = 96`).
- The DOM renderer draws `EdgeScrim` and its `.color`.
- Kotlin: `EdgeScrim(edge = Edge.bottom, color = …)` draws a vertical `Brush` with Bloom's
  smoothstep stops (`SCRIM_STOPS`), the colour's own alpha under each stop's; its colour is
  `Colors.surfaceFill` unless `.color` names one.
