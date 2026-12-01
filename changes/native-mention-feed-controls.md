---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin, for Mention's feed controls:
  - `.corner(.infinite)` draws a capsule (the corner scale's `full`, `Corner.infinite`).
  - `.when(cond, { v in v.background(…).zIndex(…) })` puts the closure's layout and paint modifiers
    on the view while `cond` holds, its text tokens (`"background/80"`) read as the modifier's.
  - `Button { Icon(.arrowUp); Text(…) }.onPress(f)` draws its trailing closure as its content, side
    by side 2 apart, as React Native's button lays its children. Before, the closure was passed as a
    second `onPress`.
  - `.flex("1")` (and `auto`, `grow`) is a weight in its stack; `initial` shrinks.
  - The `close` and `arrowUp` glyphs are drawn.
  - A background written after the view's corner is drawn in the corner's shape, as React Native
    rounds a view's background whatever the order.
