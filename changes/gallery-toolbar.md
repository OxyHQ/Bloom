---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
existing: unchanged
---

- Gallery uses the screen toolbar's control sizing, glass and safe insets. The adaptive viewer
  draws its title and count directly on the toolbar gradient. Both stay centred
  even in a browser with no share sheet. On Android the photo stays
  visible until its thumbnail takes over.
- On Android, the blur behind a gallery, sheet, menu or dialog follows the
  transition even when the presenting screen has stopped scrolling.
