---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a frame's bound of `Length.full` (`.frame(minHeight: .full)`, CSS's `min-height: 100%`) is the whole room the parent gives, and none where that room is unbounded (a scroll's content), never a least side of `Int.MAX_VALUE`: Compose threw `Can't represent a width of … and height of 2147483647 in Constraints` at the first frame, which closed Mention's app as it opened (BloomUI's Sidebar in the drawer, its list inside its ScrollView).
