---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Color(mix: a, with: b, by: t)`: a colour mixed from two colours, `a` toward `b` by a fraction (`by: 0` is `a`, `1` is
  `b`; SwiftUI's `Color.mix(with:by:)`). `a` and `b` are any colour (a role like `.muted`, `Color(hex:)`, another mix), so
  the mix follows the theme and dark mode, and `t` may be computed (`(score - 1) / 99`). It is a `Color`, so it goes
  wherever a colour goes. A literal `by:` outside 0 to 1 is B0502; the other labels are B0207. The DOM backend writes CSS
  `color-mix(in srgb, …)` over the roles' theme variables, Kotlin interpolates in sRGB at draw time (`bloomColorMix`),
  SwiftUI resolves it in the palette that paints it. The React renderer reports B0960: its colour tokens have no theme to
  mix a role in.
