---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A closure that ignores two or more of its parameters (`{ _, _ in … }`, a `Mutation`'s
  `onSuccess:`) emits TypeScript that compiles: each wildcard after the first is `_1`, `_2`, …,
  where it was `(_: A, _: B) => …`, which TS refuses.
