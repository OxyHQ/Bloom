---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Color(light: a, dark: b)`: the colour of each scheme, `a` in light and `b` in dark. Both are any colour (a role, a
  `Color(hex:)`, a mix), and it is a `Color`, so it goes wherever a colour goes. The DOM backend writes CSS
  `light-dark(a, b)` (the page's `color-scheme`, set by the theme in scope, answers it), Kotlin chooses by `LocalDark`
  where the view draws (`bloomColorPair`), SwiftUI by the palette that paints it. The React renderer reports B0960: its
  colour tokens have no scheme to choose by. Other labels are B0207.
