---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's nested functions: a `func` declared in a function's body sees the names around it and itself, so it may recurse, and is called by its labels. It is emitted as a JS function in place. A nested generic function is B0106 for now. `bloom fmt` and tree-sitter read it. **AST:** `StmtKind::Func`.
