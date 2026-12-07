---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `StatBar`, `SplitBar`, `Sparkline` and `CappedChipRow` (Mention's G11, with
  `Skeleton`, `SkeletonGroup`, `EmptyState` and `Chip`, which it already drew): `StatBar(label, value,
  max)` with `.tint`, `.trackTint`, `.thickness`, `.trailing` and `.rangeLabels`; `SplitBar(label,
  percent, left, right)`; `Sparkline(series, { width, height })` with `.tint`, `.shape` and `.filled`,
  its curve d3's monotone one, as React's; and `CappedChipRow { … }` with `.lines` and `.spacing`, a
  wrapping row that measures each pill once and keeps the "+N" pill on the last line. Device tests
  (`tests/android/MetersTest.kt`) and the `meter_nodes` golden hold them; the DOM renderer draws them
  too.
