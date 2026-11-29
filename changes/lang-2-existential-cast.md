---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `item as? Post` from an `any Titled` (Swift's dynamic cast of an existential): the `Post` when the
  value's witness is `Post`'s, else `none`, across modules too. A type that does not conform is
  B0232 there. Before, any such cast was B0213 ("a type that says how").
