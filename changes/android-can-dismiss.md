---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `canDismiss()` compiles on Android: whether `dismiss()` has somewhere to go back to in the stack in front (a screen under this one, a
  tab other than the first, a tab chosen on the screen in front). Only the web drew it, so an app that called it failed its Kotlin build.
