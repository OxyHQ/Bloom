---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a screen whose overlaid top toolbar is over media (`.topToolbarPlacement(.overlay)` with `TopToolbar(…).tone(.onImage)`) draws its first view (a profile's cover, a reel) from the window's top, under the status bar, edge to edge, as the web's page under `viewport-fit=cover`; the toolbar over it keeps the status bar's room. Its glyphs and the status bar's are light while a cover or a video is under the row, the theme's again once the screen's sticky row docks (or the page has scrolled the row's height). The tone may be chosen by a condition.
