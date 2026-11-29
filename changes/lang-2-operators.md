---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's operator functions: a type's `static func +` (`T$$add`) is what `a + b` calls.
  - The same goes for `-`, `*`, `/`, `%` and `static prefix func -` (`T$$neg`).
  - `p += q` calls a declared `static func +=` (its `inout` gives `p` back), or falls back to the type's `+`.
  - A file that names the type imports these functions with it, and its `<` too, which another file's `a < b` used to lack.
  - The formatter keeps `static func + (`.
  - tree-sitter reads operator names and the `prefix` modifier, and the highlighters scope `prefix` before `func`.
- `mutating` is now highlighted as a modifier in tree-sitter.
- **AST:** `Modifiers.is_prefix`.
- **CheckResult:** `operator_calls`, `assign_operators`.
