---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `ActivityHeatmap(days)` is drawn on Android, as the DOM draws it: weeks as columns of seven rounded cells (a quarter of the cell, 2 at
  least) coloured by the thresholds a day's count meets (`.levels`, 3/6/10 by default) over `.colorScale` (four steps of the primary
  colour by default) or `.emptyTint` (the muted fill), in UTC and ending on `.endDate` (else the latest day given, never the clock),
  `.days` back, from `.weekStart`'s weekday; `.cellSize` and `.spacing` (12 and 3), a 16 row of month names (10, the faint ink, the
  locale's or `.labels`'), a 26 column of weekday names when `.labels` gives them, and with `.onPressDay` each populated day a button
  named "date: count" handed the day. The app's days are its own structs with a `date` and a `count`. Before, `bloom check --platform
  android` stopped at "the `ActivityHeatmap` node is not supported by this backend yet".
