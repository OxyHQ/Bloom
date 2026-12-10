---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android: the pull-to-refresh disc of a refreshable `ScrollView` or `VirtualList` comes down from the screen's top room
  (`ChromeInsets.top`: the status bar and the floating top toolbar, the whole toolbar too when it overlays the content or a cover
  runs under it), the room the list keeps its first row clear of, and rests 24 below the toolbar's foot; what of it is still
  above that line is clipped, so it is never drawn under the toolbar's glass. It came down from the list's own top, under the
  status bar and the toolbar, and was hidden (Mention's feed and profile). Its place is `refreshDiscTop` and `refreshDiscHidden`
  (`RefreshPlacement.kt`, no Compose), held on the JVM by `scripts/refresh-placement-conformance.sh`. The web's `.refreshable` draws
  no disc yet (the document does not stretch, and the modifier is kept but unused), so it has nothing under its toolbar.
