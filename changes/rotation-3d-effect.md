---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.rotation3DEffect(.degrees(a), axis: (x: 0, y: 1, z: 0), anchor: .leading, perspective: 850)` (SwiftUI's): a view turned in
  depth about its anchor, its layout the unturned one's, on the web, Android and iOS. `perspective` is the eye's distance from the
  view in points (CSS's `perspective()`; none is a flat turn), and a positive turn about `y` takes the trailing edge away from the
  eye everywhere. It composes with `.offset` (the turn is inside it), `.scale` and `.rotation` and plays under `.animation`: the
  web writes `perspective()` and `rotate3d()` into the view's `transform` after its offset; Android turns the draw layer about the
  one axis written (`bloomRotation3D`, the camera `perspective × density / 72` inches away), or `bloomMotion`'s layer under a
  timing; iOS projects it as CSS does (`Turn3DEffect`, a `GeometryEffect` animatable in its angle).
