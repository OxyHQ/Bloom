---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- The TypeScript backend's `if let _ = optional` tests whether the optional holds a value; it was always true.
