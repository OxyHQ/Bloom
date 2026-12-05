---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.haptics(enabled)` on every backend that vibrates: the Kotlin runtime's long press, selection tick
  and material press ask a `BloomHaptics` scope, SwiftUI sets `bloomHapticsEnabled`, and the DOM build
  takes it as a no-op. An app turns haptics off by declaration (`.haptics(preferences.haptics)`) instead of
  providing a silent `LocalHapticFeedback` from Kotlin of its own.
