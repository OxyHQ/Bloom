---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's labelled tuples, `(min: Int, max: Int)`, written `(min: lo, max: hi)`:
  - `t.max` reads the element, as `t.1` does, and a labelled tuple converts to and from `(Int, Int)`.
  - In TS a labelled tuple is still an array, typed `readonly [min: number, max: number]`.
  - Every element is labelled, or none is (B0101).
- A dictionary's element is `(key: K, value: V)`, and `enumerated()` gives `(offset:, element:)`.
- A dictionary's or a set's sequence methods run over its elements: `d.map { $0.key }`, `d.sorted(by: { $0.key < $1.key })`, `d.contains(where:)` and the rest.
  - `filter` gives back a dictionary or a set, as Swift's does.
  - `{ k, v in … }` takes a one-tuple parameter apart.
- Swift's empty-collection initializers, `[Int]()` and `[String: Int]()`, beside `Set<T>()`.
- A `Set` var gains `insert`, `remove`, `removeAll`, `formUnion`, `formIntersection` and `subtract`, all written in place.
- **Breaking:** the standard library's two-parameter `Dictionary.filter((String, Value) -> Bool)` gives way to Swift's `filter((key:, value:)) -> Bool`. A `{ k, v in … }` closure still fits it.
- **IR:**
  - `Ty::Tuple(Vec<Ty>, Labels)`, with `Ty::tuple` and `Ty::entry`.
  - `TypeKind::Tuple(items, labels)` and `ExprKind::Tuple(items, labels)`.
  - `ExprKind::TypeApply { name: "[]", args: [the type] }` for `[T]()`.
  - CheckResult gains `elements_of`, `collected`, `splat_closures` and `empty_inits`.
