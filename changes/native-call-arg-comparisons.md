---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Kotlin: a comparison among a call's arguments or a list's items is parenthesised:
  `Row(isParent: i < last, isChild: i > 0)` emitted `Row(i < last, i > 0L)`, which kotlinc reads as
  `i` given the type arguments `<last, i>`.
- Kotlin: a struct spread with arguments over it, `Row(..last, replyBranch: b)`, names each
  parameter from the spread's fields or the arguments (the later one winning, as on TS); it emitted
  `Row(*last.toTypedArray(), …)`. A spread of a computed value is reported (`let` it first).
- Kotlin: a call that leaves a defaulted parameter out gives each later closure its own
  parameter's arity: `PostItem(post:, onOpen: { p in … }, onLike: { … })` emitted
  `onLike = { _ -> … }` for an `onLike: () -> Unit` (the arity of the parameter at the argument's
  position, `onOpen`'s).
