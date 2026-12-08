---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Animation` in the standard library: `.animation(.timingCurve(0.3, 0, 0.38, 1, duration: 770), value)`,
  `.linear(duration:)`, `.easeIn(duration:)`, `.easeOut(duration:)`, `.easeInOut(duration:)`, `.ease(duration:)` and
  `.delay(_:)` (milliseconds), SwiftUI's timings, wherever a motion token goes in `.animation(_:_:)`; a chain from an
  implicit static call (`.linear(duration: d).delay(1300)`) is typed from what is expected.
