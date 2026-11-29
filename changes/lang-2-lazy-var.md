---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `lazy var`, on a class: it is computed on its first read, once, and set as a `var` is.
  - It lowers to an empty field `lazy$x: T?` and a computed `x`, which fills the field.
  - In an `@Observable` class the field is never observed, as Swift requires `@ObservationIgnored`.
  - A value that is not a literal must name its type (B0106).
  - **Current limit:** a struct has no `lazy var` (B0106), because its getter would change the value.
  - tree-sitter, the formatter and the highlighters take the `lazy` modifier; `lazy(() => import(…))` stays a call.
- **AST:** `Modifiers.is_lazy`.
