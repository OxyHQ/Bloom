---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The Kotlin runtime has `ScreenFocusEffect` (what `.onScreenFocus` and `.onScreenBlur` compile to,
  expo-router's `useFocusEffect`): its block runs each time the screen comes into focus (it is the
  screen in front, `LocalBackInFront`, and the app is resumed) and is cancelled when it loses focus,
  so an `.onScreenBlur` body runs then. Outside a navigation host a screen is focused while the app
  is resumed.
