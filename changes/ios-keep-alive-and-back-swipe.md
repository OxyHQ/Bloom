---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- iOS: `VideoPlayer.keepAlive(true, onSuperseded:)` keeps a player as the DOM's and Android's pools do: another player starting
  never pauses it (it is told it was superseded when that one starts with its sound; a muted preview takes nothing), a view of
  it that scrolls away or whose screen is covered leaves it playing and its lock-screen controls, and a kept player paused in
  the dock stays paused as its page shows it again.
- iOS: the back swipe works as Android's Back and the web's history back: a pushed screen follows it whether or not it draws the
  system's back button, a screen's own `.onBack` runs once the swipe is let go, a `sheets:` route is the system's sheet (its drag
  down closes it), and a screen opened with `present(route)` that leaves any way but `complete` (the swipe, the drag, `dismiss()`,
  a replace) answers with `none`; `canDismiss()` is whether Back has somewhere to go (the sheet, a pushed screen, a tab other than
  the first) and `dismiss()` on another tab goes to the first.
