---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `AreaChartCard` and `TokensChartCard` (BloomUI's `ChartCards` module), ported from the kit's code: a multi-series area chart
  (stacked, overlapping or stacked to 100%; a static period pill or a `Picker` of periods, each with its data, series and delta; a
  header whose number and label follow the hovered category, a delta chip, nice Y ticks, the X axis' categories, a legend) and daily
  token usage (a sharp line over a fading area, idle days a dashed baseline, the plot across the card). Both are composed in `.bloom`
  around `ChartPlot`; their scales, ticks, stacking, delta and numbers are plain functions with their tests (`chartNiceTicks`,
  `chartStack`, `chartOverlap`, `chartFraction`, `chartAxisLabelIndices`, `chartDeltaLabel`, `chartFormatNumber`,
  `chartCompactNumber`).
