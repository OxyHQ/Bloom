---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws a standalone `Badge` as Bloom's React Native badge: the rung's full
  pill (`BADGE_GEOMETRY`, `md` 18 tall, `label-small` 20) and semibold label with no tracking, a
  leading `.icon()` at the rung's glyph size in the label's colour (hidden from assistive
  technology), the tone's paint at the style's loudness (`.tint`, else `.color`, else `danger`;
  solid, subtle, outlined), a counter's minimum width, a word's truncation, `.max()`'s `{max}+`
  and the `.dot()` status dot. `onMedia` and an attached badge's `.placement` are reported as not
  drawn yet.
- A badge's `.icon(.group)` names a glyph of Bloom's set, as `Icon(.group)` does (it was B0212,
  "which type's case is `.group`?").
