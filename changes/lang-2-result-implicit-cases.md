---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.ok(v)` and `.err(e)` make a `Result` wherever one is expected: a `return`, a ternary's branch or an annotated `let`. Before, they were B0212 ("which type's case is `.ok`?"), and only `ok(v)` and `err(e)` worked.
