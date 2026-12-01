---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- An app's `extern native` module now builds on the Kotlin backend. `bloom-native` loads `.native`
  targets' interfaces and emits each module's `interface <Name>Spec`. The functions Bloom calls go
  through `bloomNative { Name.member(…) }`, so a platform failure is a catchable Bloom error. The
  app implements `object <Name> : <Name>Spec` in the module's package, and kotlinc checks that
  object against the declaration. See docs/native-runtime-api.mdx, "An app's native modules".
