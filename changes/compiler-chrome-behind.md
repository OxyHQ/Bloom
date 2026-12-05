---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Fixed
---

- A screen with a top toolbar draws its content from the window's top: the stack's screen no longer pads the
  status bar around it, so with `.scrollEdge(.none)` the rows scroll through the status bar and the transparent
  toolbar, and with Bloom's scroll edge (the default) the page's colour is solid over the status bar. The first row
  still starts below the toolbar (`ChromeInsets.status` is the status bar's part of the room), and
  `Environment.contentInsets` does not count it twice. `crates/native/scripts/chrome-behind-device.mjs` measures
  the rows behind the toolbar, the status bar, a composer in the bottom toolbar and the navigation bar's strip.
