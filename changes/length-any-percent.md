---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A frame's length may be any percentage of its parent from `"0%"` to `"100%"` (`.frame(width: "48%")`, React Native's `width: '48%'`), without a listed token for each: the closed `"80%"`, `"90%"` and `"31%"` are gone from the length set, and every percentage is checked by its value. Web and Android already drew any percentage.
