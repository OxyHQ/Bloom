---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The theme's nine chart series are colour roles: `chart1` … `chart9` and their emphasis `chart1Active` … `chart9Active`, wherever a
  colour goes (`.foreground(.chart2)`, `Meter(…).tint("chart2/14")`). The web draws them from `--chart-<n>` and `--chart-<n>-active`, which
  the page's and a scope's stylesheet now carry (a `Sparkline`'s accent is the chart blue there too, as on Android, not the primary);
  Android from the palette's chart colours; iOS from the theme's resolved chart colours.
- The opacity scale has `14` and `26` (a bar list's rows), the tracking scale `0.06em` (a chart card's caption).
- `Tabs(…).separator(.none)`: the underline strip without its own baseline, for a row around it that draws the rule (a card's header,
  edge to edge), on the web, Android and iOS.
- Android: `Meter(…).barCorner(.sm)`, the track's and the fill's corner (the fill's end is rounded as on the web).
