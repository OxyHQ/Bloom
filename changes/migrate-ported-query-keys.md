---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Changed
---

- `bloom migrate`: an import of Mention's query keys (`@/lib/viewerQueryKeys`) whose names its
  `.bloom` port declares (`lib/queryKeys.bloom`) reads the port, `"@/lib/queryKeys"`, with no TS.
