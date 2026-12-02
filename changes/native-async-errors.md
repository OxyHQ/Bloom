---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a view's async work that throws (a press that waits, `task { try await … }`, a `.task` or
  `.onAppear` body) is logged and the app keeps running, as React Native logs an unhandled
  rejection. It used to end the app: an uncaught throw in a coroutine on Android kills the process.
  The view's scope is the runtime's `rememberBloomScope()` (its throws logged) and an effect's body
  runs in `bloomCatching { … }`; cancellation still ends the work.
