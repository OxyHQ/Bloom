---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `ProgressOutline(value, total)`: a task's progress as a stroke round the outline of the box it covers, drawn over it with
  `.overlay(ProgressOutline(progress, 100))`: as big as its room, the line `.thickness` wide (2) inside its edges, following its
  `.cornerRadius` (16), from the top centre clockwise, round capped, in `.tint` (the primary), closed at the whole total and easing
  over 200 ms. Drawn by the DOM (an SVG traced round its measured size before its first paint), Android and SwiftUI.
- Android: `.overlay(view, alignment)` on a node (`VStack { … }.overlay(…)`) is drawn (`BloomOverlay`, as on a view value) instead
  of being reported as having no `bloomOverlay`.
