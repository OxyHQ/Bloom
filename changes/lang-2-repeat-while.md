---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Swift's `repeat { … } while c`: the body runs at least once, and `c` decides each further turn.
  - It emits JS's `do … while`, and `continue` goes to the condition.
  - It takes a label, as a `while` does.
  - tree-sitter reads it as `repeat_while_statement`.
- **AST:** `WhileStmt.repeat`.
