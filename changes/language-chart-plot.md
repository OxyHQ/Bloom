---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `ChartPlot(series, $hovered)`: a cartesian chart's plot, drawn by the DOM (an SVG) and Android (a canvas): each series' line as
  fractions of its height, stacked (`.style(.stacked)`), from the floor (`.overlap`) or one fill under a line with its zeros dashed
  (`.line`), `.shape(.curved | .sharp)`, `.gridLines([fractions])`, `.palette(n)` (the theme's chart colour of the first series), and
  at the hovered category a dashed cursor and a dot per series. The pointer over it, or a finger drawn across it, sets `hovered` to the
  nearest category (`none` when it leaves). iOS does not draw it yet.
