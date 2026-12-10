---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: a screen that holds a list that pages (`.scrollTargetBehavior(.paging)`, Mention's Clips) is not wrapped in the screen's own vertical scroll: each page is the screen's height, which that scroll made unbounded, so the reel drew no page and played nothing.
