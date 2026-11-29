---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `if case`, `guard case` and `while case`: `if case let .ready(n) = load, n > 1 { … }` matches a value against a pattern, also as one clause of a condition list. A bare name binds the value whole, with no unwrap, unlike `let`.
- `for case let .ready(n) in all` skips each element that does not match, and `for x in xs where x > 0` skips each element the condition rejects. In a view's builder, `for` still takes every element (B0106).
- `bloom fmt` writes `case let`, as a `switch` does. tree-sitter gets a `case_condition`, and `for_statement` takes `case` and `where`. **AST:** `Cond::Case`, `ForStmt.case`, `ForStmt.filter`.
