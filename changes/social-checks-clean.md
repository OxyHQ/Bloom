---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- BloomSocial checks clean with no exception, so `bloom test` runs its tests (53, the live-room tray's among them), and it draws as
  before. The four places `bloom check` took for hand-made chrome are now Bloom's structure: the story's head is its toolbar over the
  media (`TopToolbar(author).presentation(.media)`), which ends with the close of the viewer's sheet that Bloom draws; the pager holds
  the room of a person far from the one in front itself (`Pager($page, users.count) { index in … }`); a shared post's card is a layer of
  the story at the fractions of its place (`.layerAlignment(x:y:)`, its width a share of the frame); and the Previous story arrow beside
  Next story is a step through the reel, which `bloom check` no longer takes for Back.
