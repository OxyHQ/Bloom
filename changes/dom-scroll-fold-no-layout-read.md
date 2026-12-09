---
package: '@oxy.so/bloom-language'
bump: patch
section: Performance
---

- On the DOM the bottom bar's fold on scroll reads no scroller's height during a scroll: it is read once and kept by a `ResizeObserver`, so a scroll event no longer lays the page out again to ask it.
