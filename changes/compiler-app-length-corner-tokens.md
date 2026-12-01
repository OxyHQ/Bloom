---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: an app's `length` and `corner` tokens (`defineTokens`). A length of points or a corner
  is a `Dp`, a percentage a `LengthFraction` that a frame's width or height fills
  (`fillMaxWidth(0.48f)`). A token named by no identifier (`"48%"`, `"13"`) gets a name the JVM
  takes (`_48pct`, `_13`), and `t.length["48%"]` reads it.
