---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `Dictionary<Key: Hashable, Value>`: `[K: V]` with any `Hashable` key, such as `[Int: Int]`, `[Double: Int]` or `[Point: String]`. `[String: V]` keeps its JS-object form. Other keys are a JS `Map`: an `Int`, `Bool` or fieldless-enum key uses it directly, and any other key uses the language's `KeyedMap`, which finds a key by `==`. A struct key is found by its fields and a payload-enum key by its case and payload. As in Swift, `-0.0` is `0.0`, and each `NaN` is its own key that no lookup finds.
  - Members: literals (`[1: "a"]`), `table[k]`, `count`, `isEmpty`, `keys`, `values`, `for (k, v) in table` and `==`.
  - Written in place on a `var` or an owned class field: `table[k] = v`, `removeValue(forKey:)`, `updateValue(_:forKey:)` and `removeAll()`.
- `Hashable` is checked and synthesized. A dictionary's key and a set's element must be `Hashable`, or the use is B0232. `Hashable` covers the built-in values, fieldless enums, and structs and enums declared `Hashable` whose members are `Hashable` (B0231 when a member is not), plus optionals, arrays, sets and dictionaries of them. A `Set` of a struct or payload enum is the language's `KeyedSet`. `Set`'s `inserting`/`removing` keep the set's class.
- The theme engine's caches can be written `[Double: Int]` with `cache[k] = v`. As a class's private field, that is written in place.
- A payload enum compared with a case (`shape == .dot`) type-checks in TS.
- **IR:** `Ty::Dict(K, V)`, `Def.hashable`, `Recv::Dict`.
