---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
---

- On iOS, `withTimeout` inherits the caller’s actor so handlers stored on that actor compile under Swift 6.
  Reaching the deadline now cancels the task and its signal, throws `TimeoutError` and drops late results
  even when the work ignores cancellation. Cancelling the caller reports `CancellationError`.
