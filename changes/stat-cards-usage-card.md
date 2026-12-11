---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `StatCards` and `StatCard` (BloomUI's `StatCards` module, `import StatCards`) and `UsageCard` (BloomUI's `UsageCard` module, `import
  UsageCard`), ported from the kit's code. Stat cards are a dashboard's headline figures: each card its icon, label, value and change
  (the chart cards' `ChartDelta`, drawn as their new `ChartDeltaChip`), a sparkline or status at its corner (`accessory`), in the plain
  look (132 tall) or the footer look (a tinted tile, a display value, a band with the delta pill), in a grid whose columns follow the
  window (`statCardsTiers`: plain 2, 3 or 4 from lg; footer 1, 2 from sm, 3 from lg or 4 from xl). The usage card shows what is used of
  a capacity (a bar of each bucket in the theme's chart colours that opens to its breakdown, free space and groups) and a plan's rolling
  limits with their reset and a plan link. One `.bloom` source draws them on the web and Android; what they compute is plain functions
  with their tests.
