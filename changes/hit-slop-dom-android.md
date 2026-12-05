---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.hitSlop` on the DOM: a press that reaches `sm`, `md`, `lg`, `none` or an exact slop past the view, per
  physical side, on a pseudo-element (`.bl-hit::after`), so layout and paint are untouched. It was B0960.
- On Android `.hitSlop` no longer emits a `hitSlop = Tokens.lg` argument the runtime does not have: Compose widens
  every press to 48 dp around its view (a minimum touch target that moves no layout), which is what a slop of the
  control scale asks for. Compose reads `touchBoundsExpansion` for a stylus only, so a press reaches no further
  than that; a view that needs more is padded. Documented on the modifier.
