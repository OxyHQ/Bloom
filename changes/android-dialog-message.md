---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
opt-in: "`.message(text)` on a `Dialog`"
---

- Android: a `Dialog`'s `.message(text)` draws, as on the web and SwiftUI: the muted line (16 on 22) under the title, which sits 4
  above it, and 16 above the content; a `none` or empty message draws no line. It was a problem ("`.message` on a `Dialog` is not
  supported"), so an app that says it did not compile for Android.
