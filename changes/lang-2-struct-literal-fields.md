---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- A struct's stored property takes its literal default's type, as in Swift: `var count = 0`, `var ratio = 0.5`, `var title = "…"`, `var on = false`. Before, it was B0101 ("needs a type"). A default that isn't a literal still needs its type written.
