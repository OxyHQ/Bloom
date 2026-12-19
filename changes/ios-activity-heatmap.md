---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`ActivityHeatmap(days)` and `ActivityHeatmapDay` on iOS'
---

- iOS: `ActivityHeatmap(days)` draws on SwiftUI as on the web and Android (BloomUI's `ActivityHeatmap`): weeks of rounded cells
  coloured by the thresholds a day's count meets, in UTC and never by the clock, with `days`, `endDate`, `levels`, `emptyTint`,
  `colorScale`, `cellSize`, `spacing`, `weekStart`, `labels` and `onPressDay`, which is given the day as the standard library's
  `ActivityHeatmapDay`. The grid's arithmetic (Bloom's `heatmapGrid`) is held to the DOM's and Android's vectors. An app's own days
  (a struct with a `date` and a `count`) are made into `ActivityHeatmapDay`s by the Swift backend, as the Kotlin one does. Before,
  an app drawing one (Bloom's Demo, Gemies' agent page) did not compile for iOS: "cannot find type 'ActivityHeatmapDay'".
