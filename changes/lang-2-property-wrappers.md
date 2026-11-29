---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's property wrappers: a `@propertyWrapper` struct or class, with `wrappedValue` (and optionally `projectedValue`).
  - They wrap a struct's or class's stored `var`, or a local at its function's top level.
  - `@Clamped(hi: 10) var level = 5` stores `_level = Clamped(wrappedValue: 5, hi: 10)`. `level` reads and writes through `wrappedValue`, and `$level` is `projectedValue`.
  - Wrappers compose in Swift's order.
  - Dispatch is static and lowered before checking.
- **Current limits:**
  - A user's wrapper on a view's property is B0106. A view keeps `@State`, `@Binding` and `@Environment`, and Swift's `DynamicProperty` is not supported yet.
  - A wrapped local inside a nested block is B0106.
  - A struct's memberwise construction doesn't take the wrapped value.
- tree-sitter, the formatter and the highlighters take `@propertyWrapper` and wrapped locals.
- **AST:** `VarStmt.wrappers`.
