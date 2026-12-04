---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The JavaScript backend preserves arithmetic grouping inside widening numeric conversions such as `gap * Double(count - 1)`.
