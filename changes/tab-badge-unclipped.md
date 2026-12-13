---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A bottom bar tab's badge is never clipped. Android's Button no longer clips its label's box to its outline (it cut off a tab's count above
  its glyph, Mention's Activity), SwiftUI's tab cell no longer clips to its label's width, and the web seats the badge in the glyph's own
  cell instead of positioning it over the tab. One placement on every platform (`badgeFrame`, `.bl-glyph-badge`, `GlyphBadgePlacement`):
  the mark's leading round sits 0.07 of the glyph in from its top end corner and a count's pill, as wide as its measured digits, grows
  toward the end. SwiftUI's tab bar now draws `Tab(...).badge(...)` (it drew none) and the system tab bar shows the count.
