---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- There is no clear glass (ADR 0015): `clear` and `.dimmed()` are an error, `there is no clear glass`, whose help says to write `.glass()`
  or `.glass(regular.tint(…))` (every glass is tinted and blurred and takes the colour of what is under it). `glassMaterial` is
  `regular` alone and the glass value's methods are `.tint()` and `.interactive()`. Android's `GlassMaterial` and `GlassValue.clear` and
  `.dimmed()`, and iOS's `BloomGlassKind.clear` and `dimmed:`, are gone. No app used them.
