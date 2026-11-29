---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `_ = value` (Swift's discard) computes the value and drops it, for example `_ = try parse(text)`. Before, it was B0202 (cannot find `_`).
