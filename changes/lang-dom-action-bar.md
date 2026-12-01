---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `ActionBar` and `Action(glyph, label)`, Bloom's engagement bar without React (a
  post's like, reply, repost, send, share and save): each action a button holding its glyph and its
  count (compact in the reader's locale, or the bar's `.countFormat`; a 0 hidden unless
  `.showZeroCounts()`), in its tone (`.tint`) while `.active`, with the tone's wash under a pointer
  or a press and a ring on keyboard focus; its press is its own. The bar's `.trailing` group sits at
  its far edge, and `.size` (or a `.controlSize()` above) and `.tint(.onImage)` paint it. The
  paints are generated from `resolveEngagementPaint`, and kept only on a page that draws a bar.
- The DOM glyph table (`/dom/glyphs`) has Bloom's social glyphs too (`LikeIcon`, `ReplyIcon`,
  `RepostIcon`, `BookmarkIcon`, `ShareIcon`…): one in its own box, or an outline, is its path, its
  box and its stroke, and `Icon` and a menu row's `.icon` draw it as Bloom does.
