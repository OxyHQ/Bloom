---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- Android: a swipe between tabs composes nothing at each frame. The bar's plate follows the pages in an effect and is read only where it is placed (the capsule, its tabs and their labels recomposed 120 times a second); a page's place beside the one in front and whether it is measured are derived, so a page recomposes or is measured again only when it comes beside the one in front, wakes or sleeps; whether the pager rests on the leading page is derived too.
