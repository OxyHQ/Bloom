---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `.navigationBarBackButtonHidden(true)` on the root of a pushed screen reaches the top toolbars inside it (`ScreenChrome(backHidden)`), so a screen that draws its own back arrow shows one, not two.
