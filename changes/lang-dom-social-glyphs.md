---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- The DOM's glyph table (`/dom/glyphs`) has Bloom's own glyphs drawn in a 24-unit viewBox and
  filled: `BookmarkIcon`, `BookmarkFillIcon`, `RepostIcon`, `ShareIcon`, `MenuIcon`,
  `GifAttachmentIcon` and `MediaAttachmentIcon`. `.bookmark` no longer fails a DOM page's bundle.
