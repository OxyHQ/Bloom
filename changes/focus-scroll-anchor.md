---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- `.focusScrollAnchor(.third | .center | .bottom)` on a vertical `ScrollView` or `ScrollArea`: where that scroll holds the view the
  D-pad's focus is on while keys drive the app (`docs/tv.mdx` §2). `.third` is every page's pivot (`spec.tv.focusPivot`), `.center`
  the middle, `.bottom` the view's foot at the scroll's foot with the overscan's share (5 %) left below it, so a profile's head scrolls
  away with its grid (Instagram TV's). Android sets that scroll's `BringIntoViewSpec` (rows and scrolls inside keep theirs); the web
  scrolls a key's focus to the same edge (`scrollIntoView`, its room in CSS's `scroll-margin-block`); iOS and tvOS take the system's focus scrolling.
