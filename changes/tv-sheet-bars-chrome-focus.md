---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android TV: every window Bloom presents over the app on a TV hides the system bars, as the app's own window does: a sheet (a film's
  About sheet no longer shows Android's status bar), a dialog, a confirmation, the keyboard's overlay and a menu that takes the focus.
  One rule in `PresentationWindow.kt`, read from `LocalTv` ([TV](docs/tv.mdx) §3); the exit dialog no longer hides them itself.
- Android TV: the TV player's chrome hiding no longer takes the focus from a control. Hidden, the chrome stays composed (only its opacity
  goes), so Captions, an action or the caption keeps the focus, and the first key there only shows the chrome again with the focus where it
  was; the picture's keys (the pager, the seek, the centre's pause), Skip's, the media keys and Back still act at once. A touch on the
  hidden chrome only shows it ([TV](docs/tv.mdx) §4).
