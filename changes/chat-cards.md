---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- BloomUI's `ChartCards`: `LineChartCard` (one series as a line over its fill, a period switcher of `LineRange`s, a headline that
  follows the hovered point, `pointTitle`, `format`, `formatAxisValue`, `shape`, `hue`, and `stats` under it) and `ChartStatTiles`
  (`ChartStatTile(label:value:hue:)`, three to a row from the small window up and two below it, the last row's tiles sharing its
  width), with their scale's functions (`lineChartTicks`, `lineChartYLabels`, `lineChartMonthTitle`, `chartStatTileRows`…).
- BloomUI's `AgentLog` (`import AgentLog`): `TaskList` (an agent's tasks, each header over the steps and chips that land under it,
  collapsing `.each` or `.all`) and `WebSearch` (its queries and visits under an optional heading, each step's sources behind a
  toggle of their icons, then their links), beside a tree guide, driven by `revealed` from real events or pacing themselves. On the
  web and Android from one source, as Gemies' chat draws them.
