---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `JSONValue.null`, JSON's `null` as a value in the standard library: a query key's element or an
  object's member that TS writes `null` (`[…, id ?? null]`), where `none` is `undefined`. On the
  right of `??`, an untyped foreign value (`JSONValue`) is no longer read as an optional, so
  `x ?? JSONValue.null` keeps its `null` (it was `?? undefined`, `none`).
