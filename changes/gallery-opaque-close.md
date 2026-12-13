---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The media viewer (`Gallery`) is opaque and has a Close control, on the web, Android and SwiftUI. Its `overlay` backdrop was every
  overlay's see-through scrim (the page's text read through it); it is now the media's canvas (`--media-canvas`, `MediaTokens.canvas`,
  `GlassTokens.mediaCanvas`), and the `page` style keeps the theme's background. Its top row holds Close at its start (it closes as a tap,
  a drag, Escape or Back does) and Share at its end.
