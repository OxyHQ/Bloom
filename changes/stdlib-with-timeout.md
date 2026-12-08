---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `withTimeout(_:_:)` and `TimeoutError` (Concurrency): the work's result, or a `TimeoutError` once the deadline passes first; the work is then cancelled and the caller goes on at once, even when the work ignores its signal (a race over `Promise`s, `withTimeoutOrNull` on Kotlin, a task group on Swift).
