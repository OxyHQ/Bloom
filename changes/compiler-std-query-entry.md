---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Performance
---

- The standard library's `Data.bloom` imports Bloom Data's query engine from
  `@oxy.so/bloom-data/query`, not the root every screen loads, so an app's first screen no longer
  carries the engine when only later screens query (Mention's web boot bundle: about 7.9 KB gzip
  less).
