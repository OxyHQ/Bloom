---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `update({ goldReputationCheck })` where a TS function takes a value (an object type, read or
  not, or a generic's `T` such as a mutation's variables) is B0201, "`{ goldReputationCheck }` is
  a closure, not an object", whose help names the record literal Bloom takes there,
  `{ goldReputationCheck: goldReputationCheck }`. A generic `T` took the closure silently, and an
  object type Bloom reads reported only the function type's mismatch.
