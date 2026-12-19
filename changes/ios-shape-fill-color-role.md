---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
existing: unchanged
opt-in: "`Shape(…).fill(role)` / `.stroke(role)` with a `ColorRole` value on iOS"
---

- iOS: a `Shape`'s `.fill` and `.stroke` take a `ColorRole` value (`Shape("square").fill(chartColorRole(hue))`), as `.background(role)`
  does, so BloomUI's ChartCards (their legends' and stat tiles' swatches) compile for SwiftUI; Gemies' iOS build stopped on them. The
  iOS apps job now runs for a change to BloomUI's views (`ui/`) too.
