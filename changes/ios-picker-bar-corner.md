---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`Picker($selection) { Option(…) }` and `Meter(…).barCorner(corner)` on iOS"
---

- iOS: `Picker` (its options as children or a builder, `.placeholder`, `.size`, `.presented`, `.disabled`) on the select family's
  pill and list, SettingsSelect's (`BloomSelectField`, the detached sheet on a phone), and a `Meter`'s or `ProgressBar`'s
  `.barCorner(corner)`: BloomUI's ChartCards (AreaChartCard's period, BarListCard's rows) compile for SwiftUI, as on the web and
  Android.
