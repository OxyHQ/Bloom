---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A paging list, in SwiftUI's spelling: `VirtualList(…).scrollTargetBehavior(.paging)` draws each
  row as a page the list's height, one per fling, through Bloom's `ScreenPager` (Mention's reels).
  `.scrollPosition(id: $current)` holds the id of the page in front both ways: the list writes it
  when a scroll settles on another page, and scrolls to the page whose id the app writes.
