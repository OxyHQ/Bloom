---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a closure passed past a skipped default (`PostItem(post: p, onLike: { … })`) takes the
  arity of the parameter its label fills. It took the type of the parameter at its position, so a
  `() -> Void` closure there came out as `{ _ -> … }` and kotlinc rejected the call.
