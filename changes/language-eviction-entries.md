---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
existing: changed
opt-in: 'import Eviction (its views replace the removed nodes)'
---

- The language's `EvictionReportCard` and `EvictionTimeline` nodes, which no runtime drew (B0960 on the web), are gone from the spec:
  the names are BloomUI's `Eviction` module's views (`import Eviction`).
