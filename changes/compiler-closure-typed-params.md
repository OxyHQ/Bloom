---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `{ (ok: Bool, s: String) in … }`, Swift's typed parameter list, is a closure of two parameters.
  It was read as one tuple's names, so passing it to an optional function type
  (`Mutation(onSuccess:)`, `useCallback`) was B0201 "takes a tuple of 2". An untyped
  `{ (a, b) in … }` still names a tuple's items.
