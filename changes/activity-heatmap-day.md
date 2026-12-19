---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`ActivityHeatmapDay`'
---

- `ActivityHeatmapDay(date:count:)`, the standard library's typed day of `ActivityHeatmap`: `.onPressDay { day in … }` is given one
  (`day.date`, `YYYY-MM-DD`; `day.count`) on the web and Android, checked as that type (before, a value of no declared type: a plain
  object on the DOM, the runtime's own class on Kotlin), and a graph's data may be a list of them (an app's own struct with a `date`
  and a `count` is still taken). Android's runtime day is now `HeatmapDay`, its own.
