---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- A view drawing `Sparkline` imports it from `@oxy.so/bloom-language/stat-bar`, which carries
  Bloom's sparkline alone, never the chart cards' index.
