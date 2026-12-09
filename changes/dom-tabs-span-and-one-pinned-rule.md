---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A tab strip is as wide as its container in every parent (the kit's `w-full` strip: the baseline runs the whole width even when the triggers do not fill it), so a screen no longer decides how wide its tabs are. A row the list pins (`.stickyIndices`) and a view `.sticky(.top|.bottom)` pins are now held by ONE rule (`[data-sticky]`, set by both), and a view pinned at the top of a screen's content is drawn on the surface by Bloom, so no screen paints its own strip.
