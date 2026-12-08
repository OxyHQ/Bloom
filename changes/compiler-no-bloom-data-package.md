---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- `import BloomData`, `.package("BloomData", …)` and `import { … } from "bloom/data"` are gone: they named the deleted
  `@oxy.so/bloom-data` package. The data layer (`@Model`, `@Query`, keyed queries) is the standard library's `Data.bloom`,
  seen with no import. No app used them.
