---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`RadialGradient(colors:center:startRadius:endRadius:)`'
---

- `RadialGradient(colors: [.primary, .clear], center: .center, startRadius: 0, endRadius: 120)` and `RadialGradient(stops: […], …)`,
  SwiftUI's: a fill of theme colours in circles round a unit point of its box, the first at `startRadius` points and the last at
  `endRadius`, over the space it is given. Drawn by the web (`radial-gradient()`), Android (`Brush.radialGradient`) and iOS
  (`RadialGradient`).
