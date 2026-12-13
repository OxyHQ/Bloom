---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: an `Int` handed to a `Double` parameter is converted (`Double(n)`), as the language widens it (spec 4.2) and Kotlin already does: `.fit(maxSide: encoding.photoMaxSide)` in oxy's upload quality stopped Gemies' iOS build.
