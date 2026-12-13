---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Changed
---

- Android TV: the overscan is part of Bloom's safe area inside the TV host (`bloomSafeDrawing`, from the window's size), which every
  `.safeAreaPadding()`, `@Environment(\.safeAreaInsets)` and the player read; the page's colour and a row's scroll reach the screen's
  edges. The TV page is the background colour, the focused scale is Android TV's 1.1, and the host hides the system bars.
- Android TV: the player's chrome is the TV's (the author and caption at the leading side, the app's actions at the trailing side, a
  thin progress line between the times), not the phone's bar.
- BloomUI: `TVShell` keeps its rail composed and hides it on a full-screen page (`rail: false`); the rail's glyphs are larger and plain.
