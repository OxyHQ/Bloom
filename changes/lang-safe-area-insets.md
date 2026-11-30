---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `@Environment(\.safeAreaInsets) private var safeAreaInsets`: the device's safe-area insets as
  the standard library's `EdgeInsets` (`top`, `leading`, `bottom`, `trailing`, in points), read as
  the view is drawn and drawn again when they change, in place of
  `react-native-safe-area-context`'s `useSafeAreaInsets()` in `.bloom` code.
