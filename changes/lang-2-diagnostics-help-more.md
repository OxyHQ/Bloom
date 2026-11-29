---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- 43 more errors say how to fix them, including:
  - every `Package.bloom` manifest error (arguments, labels, strings, arrays, versions, platforms, targets, dependencies);
  - the parser's malformed members, tuples, accessors, `==`, a second `body`, and an unclosed bracket;
  - `return` without a value, `.x` and `?.` on optionals, `await` of an `async let`, a JSON read, a tuple-closure's names, an `inout` argument without `&`, and an unexpected character.
- 19 diagnostics remain without a help line (`tests/diagnostics.rs`).
