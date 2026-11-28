---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom new` writes a 2.0 root view, `public struct App: View { public var body: some View { … } }`, instead of the retired 0.x `public view App` (B0950). Found by lang-native-android-7 while checking 1.9.0.
- A build with `native: .island` modules and no `bloom-native` now says the native backend was not found beside bloomc or on PATH (this release does not ship it yet), and to set `BLOOM_NATIVE`. Before, it showed the PATH lookup's own error ("Permission denied").
