---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a view's `.onDisappear { … }` (a `defer` at the top of a view effect) runs when the view
  leaves or the effect's id changes, as on React, and no longer as soon as the view appears. The
  effect now waits for its cancellation (`awaitCancellation()`) before its `finally`.
