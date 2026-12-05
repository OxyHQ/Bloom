---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.restorationKey("feed")` on the DOM (it was ignored), now also on `ScrollArea`, `ScrollView` and `SuggestionStack` beside `VirtualList`: a scroller inside the page goes back where the person left it after a push and Back, Forward, and a reload. The navigator saves each keyed scroller once when it leaves (into its history entry's state and `sessionStorage`), and a scroller drawn under an entry that holds an offset goes there as soon as its content is tall enough (told by `ResizeObserver`, never polled; it yields to a wheel, a touch or a key). Nothing is written while scrolling, and a page that never calls the modifier carries none of the code. The document's own scroll stays the browser's. See [scroll restoration](../docs/web-scroll-restoration.md).
