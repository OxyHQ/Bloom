---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `fallthrough`: a `switch` case's last statement, after which the next case's body runs too, without testing its pattern. A next case that binds names, or a `fallthrough` anywhere else, is B0106. tree-sitter reads it as a control-transfer statement. **AST:** `StmtKind::Fallthrough`.
