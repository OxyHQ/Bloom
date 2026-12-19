---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`RadialGradient(…, center: UnitPoint(x:y:), …)`'
---

- `RadialGradient`'s `center:` takes SwiftUI's `UnitPoint(x: 0.37, y: 0.32)` beside the named points: a centre by its fractions of
  the box, for a light's highlight off the middle. The DOM draws it as `radial-gradient(… at 37% 32%)`, Compose as the brush's
  centre and SwiftUI as its own `UnitPoint` (BloomUI's `UnitPoint` is SwiftUI's).
