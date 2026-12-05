---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TopToolbar(…).frame(maxWidth: W)`: the bar is as wide as the column under it and sits in the middle of the screen, so its title is centred on the column, not on the window. A screen names its column once (`let mainWidth`) and the content, the toolbar and the bottom toolbar (the composer) use it, so the three line up. DOM and Android; the iOS navigation bar owns its width, so SwiftUI keeps the value and does not apply it.
