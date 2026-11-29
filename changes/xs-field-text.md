---
package: '@oxy.so/bloom'
bump: patch
section: Changed
---

- A single-line `TextField` (and an `InputGroup` field) at `xs` sets its value in `caption-1` (12/16), as an `xs` `Button` labels, instead of `body` (14/20): the 24 `xs` field had 2pt above and below its line, it now has 4. `sm` and up, multi-line fields and the floating label keep `body`.
