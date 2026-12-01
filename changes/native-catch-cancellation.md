---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Kotlin, a `catch` and `try?` see a coroutine's cancellation again, as Swift's see `CancellationError` (1.15.0 rethrew it before the `catch` ran): `TaskGroup.values()` cancelled while it waits cancels its tasks instead of leaving them running. Traps (a failed `!`, an index out of range, overflow, a failed cast) still pass every `catch`.
