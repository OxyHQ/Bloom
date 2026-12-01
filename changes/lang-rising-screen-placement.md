---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A screen's header placement (`.headerPlacement()`), its Back (`.onBack()`, and
  `.navigationBarBackButtonHidden()`, which is `.onBack(null)`) and its reselect (`.onReselect()`) rise
  from a view it draws, as its title and toolbar already did. A route whose root is a host view
  around a shared screen (Mention's `ProfileWebScreen` drawing MentionProfile's `ProfileScreen`)
  gets the overlay header, the Back and the reselect the shared screen's root declares; before,
  they drew nothing there. The root's own still win.
  A Back or reselect closure that is new on each render of the view rises as one stable function
  that calls the newest, so it doesn't draw the screen's header again; an `AppLayout`'s own
  `.onReselect` stays its own.
