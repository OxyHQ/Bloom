---
package: '@oxy.so/bloom-language'
bump: minor
section: Breaking
---

- `Sparkline` is imported from `@oxy.so/bloom-language/stat-bar` (meters, progress bars and
  sparklines), no longer from `/chart-cards`. Its control imports Bloom's
  `@oxy.so/bloom/chart-cards/sparkline` alone, so a view drawing a sparkline on an app's first
  page no longer evaluates `@oxy.so/bloom/chart-cards`'s index (every card). Compiled `.bloom`
  code picks the new entry up when it is rebuilt; no app imports it by hand.
