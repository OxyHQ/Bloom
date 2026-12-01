---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Kotlin: the standard library's `Logger` runs natively (`LoggerExterns.kt`, written into a
  project that uses it).
  - A line goes to Logcat under `subsystem:category` at its level's priority.
  - With a sink installed (`bloomLogSink`, a crash reporter or a test), every line goes there
    instead, as the TypeScript runtime's `setLogSink` does. `print` goes to the same sink.
  - `debug` lines are kept only in a debuggable build. The generated activity sets
    `bloomDevelopment`.
