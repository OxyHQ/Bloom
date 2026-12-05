---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime draws `IconCircle` (the glyph on the primary-subtle disc, 64 across, 52 at `.lg`, a caller's
  `.frame` sizing it), `ButtonGroup` (buttons in one capsule of glass 36 high, 44 in a top toolbar, a hairline between
  the segments; `.axis`, `.dividers`, `.separated` and `.size`) and `ListItem` (Bloom's list row as the Kotlin runtime
  draws it: `.prefix`, `.content`, `.supporting`, `.supportingLines`, `.trailing`, `.density`, `.compactPadding`,
  `.active`, `.disabled`, `.label` and `.onPress`, a button named by its title when it has a press). They were B0960.
  Their CSS is in a page only when it draws them.
