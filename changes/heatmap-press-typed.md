---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: changed
approved: 'coordinator, 2026-12-20: blocks every Gemies pin past #2304'
---

- Android: `.onPressDay { day in … }` on an `ActivityHeatmap` compiles. The Kotlin backend bound the closure untyped and called it
  in place, so `day` had no type. It is now a typed value, `(ActivityHeatmapDay) -> Unit`, before it is called. The Demo example
  draws one, so kotlinc compiles it on every push that reaches Android.
