---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- On Kotlin, a screen's `.footer { … }` draws at the screen's foot, and the content keeps its height clear. `.replacesBottomBar()` hides the app's bottom bar while that screen is in front. Mention uses them for its signed-out "Don't miss what's happening" banner.
- On Kotlin, `.headerPlacement(.overlay)` starts a screen's content under the floating header. A `VirtualList`'s `.headerContent` rises under it, the way a profile's banner does.
- On Kotlin, `Button(…).inverted()` takes the theme's text colour as its fill and the background as its label, as Bloom's `inverted` does: the banner's "Create account".
