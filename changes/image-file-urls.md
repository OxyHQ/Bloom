---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On Android an `Image` (and the pill composer's tiles) loads a `file:` or `content:` URL, and turns a photo upright by its EXIF orientation; a `file:` URL left the placeholder.
