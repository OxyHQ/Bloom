---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Added
---

- The Kotlin runtime's `BloomPlatform.context` (`so.oxy.bloom.std`): the application `Context` for an app's `extern native` objects, set by a manifest provider (`BloomPlatformInit`) as the app starts, both in an app `bloom-native` writes and in one that links `:bloom-islands`.
- `bloomNative { … }`, which an `extern native` call goes through: a platform failure that would be a trap in Bloom code (a `NullPointerException` in the object) is a Bloom error a `catch` sees (`BloomNativeError`); other exceptions pass as they are.
- `bloomOnMain(listener)`, which an `extern native` module's events go through: delivered on the main thread on Android, so a listener may write state a view reads.
