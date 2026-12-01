---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `Row(title)` as Bloom's `Item` on a phone (the runtime's `ItemRow`):
  `.leadingView()`, the title (the size's control label type, `.lines()`) over `.subtitle()` (13 on
  16.9, the secondary text, two lines), then `.trailing()`; the size's `ITEM_GEOMETRY` or
  `.density("comfortable" | "compact")`; at least 44 tall with a press; 8 round, filled when
  `.active()` or `.selected()` (the surface) or `.highlighted()` (the muted fill); `.destructive()`
  paints the title in the error colour; pressed at 0.6, `.disabled()` at 0.5 with no press. A slot
  given only when a condition holds (`.trailing(if isActive { Icon(…) })`) is no slot otherwise.
  React Native's Android ripple is not drawn.
- Kotlin: a node's `.trailing(if c { … })` draws its view when `c` holds (it drew nothing).
