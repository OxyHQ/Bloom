---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Kotlin, `Int` overflow traps as Swift's does: `+`, `-`, `*`, their compound assignments and unary `-` are `Math.addExact` and its kin, and `&+`, `&-`, `&*` still wrap.
- On Kotlin, a trap passes every `catch` and `try?`: a failed `!`, an index out of range, overflow, a failed cast, the JVM's own errors, and a coroutine's cancellation, which a `catch` used to swallow. What `throw` raised and an extern's platform failure are caught as before.
