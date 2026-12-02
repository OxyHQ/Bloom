---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `defineTokens({ length, corner })`: an app's own frame lengths (points, or a percentage of the
  parent such as `'48%'`) and corner radii, for values Bloom's scales lack (Mention's skeleton lines
  at 34–94%, a 5pt corner). `.frame(width: t.length['48%'])` and `.corner(t.corner['5'])` draw
  them; before, a `corner` token drew Bloom's default radius. A length that is not points or a
  percentage (a CSS variable) is refused, since Android and iOS have none.
