---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Kotlin, three of the language's latest values compile and draw:
  - a glyph as a value (`NoteTip(icon: .repost)`, a `Glyph` field drawn with `Icon(tip.icon)`) is the runtime's `Icons.repost` (`IconData`);
  - `@Environment(\.safeAreaInsets)` is the std's `EdgeInsets` of the window's safe area in points (Compose's `WindowInsets.safeDrawing`, leading and trailing by the layout direction);
  - `@Environment(\.openURL)` opens a link through the platform, and `openURL(url) { accepted in … }` is told whether anything could open it.
