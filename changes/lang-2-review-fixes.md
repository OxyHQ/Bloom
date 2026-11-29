---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Review fixes (Devin on #1104, #1105 and #1107):
  - An `as?` from an `any P` at a module's top level no longer throws as the module loads: the
    conformance witnesses come before the items, a value that is not a path is read once without a
    temp, and another module's witness interface is named by an import type.
  - An optional range's `contains`, `count`/`first`/`last` and sequence members (`r?.count`,
    `box?.range.map { … }`) are `none` with it instead of throwing or giving a wrong count.
  - A computed range of indices slices an array (`xs[window()]`, `xs[box.range]`), and so does
    `xs?[1..<3]`.
  - `value /= divisor` of a `Double` by an `Int` no longer truncates.
  - `pairs?.sorted()`, `?.min()` and `?.max()` on an optional list of tuples are `none` with it.
  - A type's `/=` and `%=` operator functions are imported with it across files.
  - `a > b` and `a <= b` of a `Comparable` type read `a` before `b`.
  - `nil` is a name where a name goes (`{ nil: Int }`), never renamed to `none`.
  - An optional `Result`'s `.success(…)` / `.ok(…)` takes its payload type.
  - `.scrollLinked` without its required `over:` is B0207, where it compiled and failed at the draw.
