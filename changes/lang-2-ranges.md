---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's ranges: `a..<b` is a `Range<Bound>` and `a...b` a `ClosedRange<Bound>`, for any
  `Comparable` bound (`0.0...1.0`, `"a"..."m"`), a `{ lowerBound, upperBound }` value at run time.
  They have `lowerBound`, `upperBound`, `isEmpty` and `contains(x)`, and with `Int` bounds they are
  a `Collection`: `count`, `first`, `last`, `for`, and every sequence member (`map`, `filter`,
  `enumerated`, …). `for i in r` over a range value is a counting loop, and nothing builds an
  array unless it needs one. `xs.indices` is a `Range<Int>`. `Range<T>` and `ClosedRange<T>` are
  built-in type names, and the standard library's `ClosedRange` struct is gone.
- A range of indices slices an array: `xs[1..<3]`, `xs[1...2]`, `xs[r]`, and Swift's one-sided
  `xs[2...]`, `xs[..<n]`, `xs[...n]` (JS's `slice`). A slice is not assignable (B0205), and a
  one-sided range outside a subscript or a pattern is B0201.
