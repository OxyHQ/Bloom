---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `bloom fmt --fix` keeps the parentheses a JS `slice` needs when it rewrites it to a subscript:
  `(xs ?? []).slice(0, 5)` is `(xs ?? [])[0..<5]`, no longer `xs ?? [][0..<5]` (the slice of `[]`,
  so every item was drawn), and a bound that is not one operand is parenthesised
  (`xs.slice(a ?? 0, n)` is `xs[(a ?? 0)..<n]`). A test holds the formatter to the tree of every
  expression form written as a parenthesised operand.
