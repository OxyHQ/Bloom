---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.onVisible { visible in … }` (`.onVisible(0.6) { … }`) on any view, on the DOM and Android: told `true` once at least that share of the view (half by default) is on screen, inside the window and every scroller around it, and `false` once less of it is or it goes while it was. What impressions are counted from: the DOM shares one `IntersectionObserver` per threshold (`geometry.ts`), Android reads the view's bounds in the window clipped by its ancestors each time it moves (`bloomOnVisible`).
