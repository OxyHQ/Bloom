---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a trailing closure on a struct view fills its first function prop no argument names.
  Before, a view's props had no labels for the slot search, so `FlowAction(label:, pending:) { … }`
  with `var disabled = false` before `let action` passed the closure by position into `disabled`;
  it is now `action = { … }`.
