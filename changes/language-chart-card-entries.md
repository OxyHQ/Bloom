---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- The language's `AreaChartCard` and `TokensChartCard` nodes, which no runtime drew (B0960 on the web, nothing on Android or iOS),
  are gone from the spec, and with them the `areaVariant` set: the names are BloomUI's `ChartCards` module's views
  (`import ChartCards`), drawn over the new `ChartPlot` node.
