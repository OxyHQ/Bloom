---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `Skeleton`, `SkeletonGroup`, `Badge`, `Chip` and `EmptyState` (before, each
  was `the … node is not supported by this backend yet`), in the page's own colours: a badge's
  style, tint, size, glyph, `.dot()` and `.max()`; a chip's style, tint, size, `.toggle()`,
  `.selected()` and `.onClose()`; an empty state's glyph, description, style, media, actions,
  illustration and caption. A badge's `.color` and `.placement`, a chip's `.hue` and an empty state's
  `.suggestions` are reported when the file is emitted.
- A glyph is written by its name where a modifier takes one (`EmptyState("…").icon(.robot2)`,
  `.trailingIcon(.arrowRight)`); the checker answered `B0212 which type's case is …`.
