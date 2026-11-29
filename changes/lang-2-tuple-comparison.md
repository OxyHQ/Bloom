---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Tuples compare lexicographically, as in Swift: `(a.major, a.minor) < (b.major, b.minor)`, with `<`, `<=`, `>` and `>=`. This covers up to six elements, each a number, string or date, a `Comparable` type, or a tuple. Such tuples sort with `sorted()`, `min()` and `max()`, and fill a generic `T: Comparable`.
