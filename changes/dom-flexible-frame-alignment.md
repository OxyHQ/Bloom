---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A flexible frame (`.frame(maxWidth:)`) is centred unless the view says its own alignment (`.alignSelf`): then that alignment places it, so an app no longer resets the frame's automatic margins to keep a view at its column's start.
