---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android: `Text(…).strikethrough()` draws a line through the text (with `.underline()` too when both are written). Compose's `Text`
  took no `strikethrough`, so `bloom check --platform android` reported it undrawn and an earlier price struck through beside a price
  did not build.
