---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `if let x = self.field` (and `guard let`, a `case`) of a class instance's field binds a copy,
  as Swift's does: the TS no longer reads the field again where the binding is used, so a
  closure over the binding type-checks (TS keeps no narrowing of a property in a callback) and
  another task's write across an `await` does not change it.
