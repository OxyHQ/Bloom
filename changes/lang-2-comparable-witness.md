---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A generic `T: Comparable` is now given its type's `<` beside its `==`: JS's for numbers, strings and dates, a type's `static func <`, or an enum's case order. Before, `a < b` and `sorted()` on a `T` were JS comparisons, which ordered structs and enums wrongly. A type that does not order is B0232. **IR:** `Bound::Comparable`, `WitnessArg::Lt`, `Ordering::Native`, `Ordering::Witness`.
