---
package: '@oxy.so/bloom-data'
bump: minor
section: Added
---

- `@oxy.so/bloom-data/query` (internal): the query engine as Bloom's standard library imports it,
  so a screen that queries loads it and the root does not. Apps keep importing everything from
  `@oxy.so/bloom-data`.
