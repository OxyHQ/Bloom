---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android, the D-pad ([TV](docs/tv.mdx) §2): a `Button` the focus is on inverts its fill (the foreground colour as its fill, the
  background as its label, in its own shape; no ring, no shadow), and while keys drive the app every scroll holds the focused view at
  `spec.tv.focusPivot` (0.3) of its length from its leading edge, so a row's focused card stays put while the row moves under it
  (`BloomFocusHost`, at the app's root). Touch shows and scrolls as before.
