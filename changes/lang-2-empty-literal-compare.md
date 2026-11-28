---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- A dictionary or an array compared with an empty literal (`cache == [:]`) type-checks in TS. The literal's temp is now typed as the value it is compared with, not as TS's `{}`.
