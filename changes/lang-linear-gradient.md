---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `LinearGradient(colors:startPoint:endPoint:)` and `LinearGradient(stops:startPoint:endPoint:)`,
  in SwiftUI's signature: colour tokens evenly spaced, or `Gradient.Stop(color:location:)` (and
  `.init(color:location:)`) each at its own location, from one unit point of its box to another
  (`.top`, `.bottomTrailing`, …). It takes the space it is given, as SwiftUI's does, except for
  a side its `.frame` sets. React Native draws it with `experimental_backgroundImage` and the web
  with `background-image`, its colours from the theme. `.clear` is SwiftUI's name for the
  transparent colour. The TS constructor is `LinearGradient(gradient, startPoint, endPoint)`, with
  `GradientStop` and `GradientColors`.
