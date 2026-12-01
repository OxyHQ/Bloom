---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Logger.setSink(_:)` in the standard library's Logger: every line from then on (each `Logger`'s,
  and `print`'s) goes to the app's sink, `(LogLevel, subsystem, category, message)`, instead of the
  console or Logcat; `debug` lines still only in development builds. On TS it installs the sink in
  the same runtime module the Logger writes to (import `Logger$$setSink` from the standard
  library's `Logger.bloom`, not from `@oxy.so/bloom-language`); on Kotlin it sets `bloomLogSink`.
