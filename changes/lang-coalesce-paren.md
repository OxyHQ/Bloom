---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- `a ?? (s == "GET")` and `a ?? (b && c)`, with `a: Bool?`, are a `Bool`, as Swift's `T? ?? T`
  is. A parenthesised right side was read as the optional it was checked against, so a function
  returning `Bool` reported B0201 (oxy-core-bloom-1's G8).
