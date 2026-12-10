---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android a `NavigationStack`'s leading page (`leading:`, a camera before Home) settled open is the page in front: the videos it
  draws, and those of a sheet over it (a story's ground, a GIF in a sticker tray), play instead of being paused as a covered page's
  are, and the tab under it is no longer in front (its feed's videos pause while the leading page is open).
