---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's same-type requirements: `where U == T` on a function, and `extension Array where Element == String { … }`, whose members belong to `[String]` only, with `Element` being `String` in them. It can be mixed with conformances (`where T: Equatable, U == T`). On a type's own declaration it is B0106. `bloom fmt` and tree-sitter's `where_clause` read it. **AST:** `FnDecl.same_types`, `ExtensionDecl.same_types`.
