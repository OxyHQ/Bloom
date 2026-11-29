---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's collection API:
  - `xs.reduce(into: initial) { acc, x in … }`: the closure changes `acc`, a copy of `initial`, in place.
  - `xs.contains(where:)`: the built-in `contains(x)` no longer hides it.
  - An array literal is a `Set` where a `Set<T>` is expected (`let s: Set<Int> = [1, 2]`).
  - `Int.max` and `Int.min` are JS's safe-integer bounds.
- **CheckResult:** `set_literals`, `ClosureInfo.returns_first`, `CallRes::Method` with `reduceInto`.
