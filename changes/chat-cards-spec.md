---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Compatibility
existing: unchanged
---

- The language's `LineChartCard`, `ChartStatTiles`, `TaskList` and `WebSearch` nodes, which no runtime drew (B0960 on the web,
  nothing on Android), are gone from the spec: the names are BloomUI's views (`import ChartCards`, `import AgentLog`).
