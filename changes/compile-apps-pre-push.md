---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- The pre-push hook compiles the example apps and an app of every BloomUI and BloomSocial module with kotlinc (`compile-apps.sh --hook`, about a minute warm) when a push changes the checker, the Kotlin backend, the CLI, the Android runtime, the standard library, BloomUI or the examples, where the Android toolchain is installed (else it skips with a warning): CI validates pull requests and main, not a push to `bloom`.
