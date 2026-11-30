---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A field of a TS call's inferred result (`let clock = useClock()`, a hook returning an object literal) is TS's to write, as a TS-declared value's is: `clock.time += 5` no longer fails with B0403 "immutable". A prop stays its parent's, whatever its type.
