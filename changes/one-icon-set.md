---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- Bloom's icon set is Material Symbols (Outlined, weight 400; Apache-2.0) and Oxy's own marks, from one source folder,
  `runtime/icons`, which `runtime/icons/generate.py` writes for the web, Android and SwiftUI (docs/icons.mdx). Every name apps write
  draws as before by name, now with the set's outline and filled forms; Mention's engagement glyphs (like, reply, repost, share,
  bookmark, the menu, media and GIF) are Material's, no longer copies of other companies' icons. Oxy's own marks are new or redrawn:
  `.verified`, `.fediverse`, `.clips`, `.watch`, `.mention`, beside `.faircoin` and `.liveRoom`.
- Every glyph fills by the nonzero rule on every platform (the web and SwiftUI filled even-odd, Android nonzero).
- `Icon(…).label("…")` on the web names the glyph as an image; without it the glyph stays hidden from assistive technology.
