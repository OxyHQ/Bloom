---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a labelled closure argument now takes the arity of the parameter it names. Before, it
  took the arity of the parameter at its position. With a defaulted closure prop skipped
  (`ProfileScreen(username, row:, onBack: { dismiss() })`), a `() -> Void` closure was emitted as
  `{ _ -> … }`, the arity of the k-th prop, and kotlinc rejected it. The new golden is
  labelled_closure_arity.
