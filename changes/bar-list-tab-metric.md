---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
opt-in: 'BarListTab(…, metric:, metricLabel:)'
---

- `BarListTab` takes its own `metric` and `metricLabel`, over the card's: one tab of a `BarListCard` can print its rows' shares of a
  count and another its rows' values (a rent, through the card's `format`). A tab that names neither shows the card's, as before.
