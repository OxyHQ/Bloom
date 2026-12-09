---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A paging list (`.scrollTargetBehavior(.paging)`) scrolls with its host on the DOM, as every list in a screen does: the document on a page, a bounded host's pane (the compact pane, a Deck's part), a sheet's body. It no longer scrolls inside a box of its own, so a drag anywhere on the page and the page's scrollbar move it. While it is in the page its scroller snaps a page at a time (`[data-bl-paging]`: `scroll-snap-type: y mandatory`, each row `scroll-snap-stop: always`), and lets go when the screen leaves. Each page is the scroller's room under the chrome, as the old kit's `ScreenPager` measured it: the window (`100dvh`) or the host's box (`100cqb`), less the frame's gaps, the top toolbar unless it floats over the content, the bottom toolbar and the page's bottom bar (`--bl-bottom-bar`, which `BottomBar` publishes from a `ResizeObserver`).
- The page in front written to `.scrollPosition(id:)` is the one across the middle of that scroller, said by an `IntersectionObserver` rooted at it: no scroll listener and no layout read during a scroll.
