---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- The language's `StatCards`, `StatCard` and `UsageCard` nodes and the `statCardsVariant` token set, which no runtime drew (B0960 on the
  web, nothing on Android or iOS), are gone from the spec: the names are BloomUI's `StatCards` and `UsageCard` modules' views (`import
  StatCards`, `import UsageCard`).
