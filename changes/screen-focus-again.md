---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `.onScreenFocus(initial: false) { }`: a screen that became visible again. The body runs each time the screen is in front
  again (popped back to, its tab chosen again, the app or the page back in front while it is the screen shown), never at its
  first appearance (its own `.task` reads what it shows then), and never while it is covered, in a tab not shown or in the
  background. A store that is no keyed query reads its own again there, declared once on the screen:
  `.onScreenFocus(initial: false) { Task { await inbox.reload() } }`. The web runs it over the stack's `screenActive` and the
  page's visibility, Android over `ScreenFocusEffect(initial = false)` (the screen in front and the app resumed), iOS over
  `onScreenFocus(initial:)` (the view on screen and the scene active).
- Keyed queries take `refetchOnScreenFocus` (`@Query(key:)`, `@PagedQuery`, `useKeyedQuery` and their `observe…` forms,
  default `false`): the screen the view is drawn in, in front again, reads a stale value again, as `refetchOnFocus` does for the
  app; a fresh value, a disabled key, a read in flight and an offline device read nothing. A paged key reads every page it holds
  again. A read with no view has no screen on Android.
