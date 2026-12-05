---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `Viewport.shared.regular`: the window's size class, observed. A window 768 CSS pixels wide with a fine pointer on the web (600 dp on
  Android) is regular; a phone or a touch screen is compact. A view that is one thing on each (a menu or a slider) reads it through a
  member (`private let viewport = Viewport.shared`) and is drawn again when the window crosses.
