---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- Web screens are one flow column in every host: toolbar, content and bottom toolbar one after the other, the bars `sticky` at the edges of whatever scrolls the screen (the window in the document, the pane in a bounded host: the compact pane, a Deck's part). The bounded hosts no longer lay the toolbar over a padded scroller: no padding for a bar, no bottom clearance, no content masks, no z-index on the bars, no absolutely placed tab bar. The toolbar no longer covers the scrollbar, the first row starts under the pinned strip and the last row ends right above the banner. Lists and scroll restoration use the scroller that actually scrolls them; a list's end mark makes its observer when it enters the page.
