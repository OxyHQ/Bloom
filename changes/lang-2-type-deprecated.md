---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Deprecated
---

- `type X = T`: write Swift's `typealias X = T`. Each use warns (B0951) with the rewrite as its fix-it. `bloom fmt --fix` applies it, and so does the editor's quick fix.
