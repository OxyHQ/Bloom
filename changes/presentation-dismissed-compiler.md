---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `BottomSheet` takes `.onDismissed` (the dialog's), and the Kotlin and SwiftUI backends emit it on a `Dialog` and a `.sheet`'s
  `BottomSheet` (`BloomDialog(onDismissed:)`, `BloomSheet(onDismissed:)`, `bloomDetachedSheet(onDismissed:)`) where Kotlin reported
  it on a `Dialog` and both refused it on a `BottomSheet`.
