---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- An extension's `init` is called with a defaulted parameter left out or a trailing closure
  (`QuerySpec(key: k) { signal in … }`): the call takes the `init` its labels fit, as Swift's
  does, where only one by its exact labels was found before.
- A generic `init` (or function) whose result is an expected type takes its type arguments from
  it before its closures are checked: `Box { s }` where a `Box<String?>` is expected is a
  `Box<String?>`, its closure's `String` coerced, not a `Box<String>` that fails to fit.
