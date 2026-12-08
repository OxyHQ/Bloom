---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `.onLayout { event in … }` on the DOM: the view's frame (`event.nativeEvent.layout`) after each layout that changes it,
  measured by the runtime (`ResizeObserver`), to time what a view plays from its own size (a phrase travelling its
  overflow). `.animation(cond ? Animation.easeIn(…) : Animation.linear(…), value)` is typed as a timing each way, and a
  mask's size changes at once (only its position plays).
