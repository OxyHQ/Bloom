---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.colorPalette(_:)`: the palette of a view's colour as a server solved it where the colour was saved (a profile's, an account's
  theme), so the view is drawn in it on its first frame with no solving on the page: a profile with its own colour no longer waits
  for the engine the first time it is opened. A palette names its colour and its engine (`PALETTE_ENGINE`); one of another engine
  is not drawn. Android and iOS take it as nothing (they solve on the device).
