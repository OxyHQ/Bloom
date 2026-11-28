---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `KeyedMap`, `KeyedSet` and `hashKey`: the `Map` and `Set` subclasses behind a compiled `.bloom` module's `[K: V]` and `Set<T>` of a struct, a payload enum or a `Double`. They find a key by Bloom's `==` (structurally; `-0` is `0`, and `NaN` equals nothing), in insertion order.
