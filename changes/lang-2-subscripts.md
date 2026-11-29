---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's subscripts: `subscript(row: Int, col: Int) -> Int { get { … } set { … } }`, or a getter alone. `grid[r, c]` reads it and `grid[r, c] = v` (`+=` too) writes it: a class's in place, a struct's on a copy written back to its place. A type may have several, told apart by their parameters. Assigning through a get-only one is B0403, and an index with no subscript of its count is B0207. `bloom fmt`, tree-sitter (`subscript_declaration`; a `subscript_expression` takes several indices) and the TextMate, highlight.js and Prism grammars read it. **AST:** `TypeMemberKind::Subscript`; an index of several is an `ExprKind::Index` of an `ExprKind::Tuple`.
