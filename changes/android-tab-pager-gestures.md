---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android's tab pager: the page a swipe settles on is the tab chosen again. The settle compared the pager with the tabs of its first frame (Mention's Profile becomes a page once the session says who the reader is), never matched again, and the tab chosen stayed Home whatever page was in front: the bar's plate on Home over Notifications, a press on Home doing nothing, the wrong page's videos playing. The pages changing under the pager keep the tab chosen in front, and a settle a finger made ticks.
- Android: a tab page writing another address of itself (Clips following its reel, `replace(href: "/clips/<postId>")`) stays the tab's page, shown in place with the bar under it and swipeable to its neighbours; it pushed a Clips screen with Back and no bar over the root at the reel's first swipe. Only a push opens a clip as a screen of its own.
- Android: a horizontal swipe a page's own scroller started (a carousel, a strip of chips, a profile's tab strip) is that scroller's to its end, its leftover and its fling included, as ViewPager2 decides at the touch; the tabs paged in the middle of it, and a carousel's fling at its end flung them to the next tab. A swipe no scroller of the page can take still pages them, and a tap always reaches what it lands on.
- Android: with a leading page (a camera before Home) the reveal drawer's edge drag yields to it, so the drawer is its menu button's alone and never races the pager for one finger.
