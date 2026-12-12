---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `PriceChart` (BloomUI's `ChartCards`): a price over time as a market's page draws it, over `ChartPlot` and Bloom's `Button`: the line
  in the success or error text by the way it went since its previous close (a short-dashed line across), the fill under it, volume
  bars when there is volume, the range chips under it (`ranges`, `range`, `onRangeChange`), and the scrub's point through a
  `hovered` binding so the screen shows its price. Its scale is `priceChartScale` and its colour `priceChartRose`, with their tests.
