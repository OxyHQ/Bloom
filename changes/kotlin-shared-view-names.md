---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- Android: a view or struct name two modules declare (an app's `AccountSettings` beside OxyServices' own) is called, in each
  file, with the declaration that file sees: its own module's, else the one module it imports that declares it. A library's
  call with a trailing closure no longer has it land, unnamed, in another parameter of the app's view of that name, which Kotlin
  refused (`Function0<Unit>` where `AccountArchiveOptions` was expected).
