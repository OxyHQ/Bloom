---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's condition lists: `if let a = x, let b = a.y, b > 0 { … }`, in `if`, `else if` and `guard … else`. Each clause holds in turn. Its bindings and narrowing are in scope for the clauses after it and for the block (for `guard`, after it). A clause after the first is evaluated only when the ones before it hold: TS gets one `&&` chain, with a temp set in place for a value read more than once. `bloom fmt`, tree-sitter (`condition` repeats), the spec's EBNF and the highlighters (no new tokens) read it. **AST:** `Cond::List`.
