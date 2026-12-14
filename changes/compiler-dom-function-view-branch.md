---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- On the DOM renderer, a function whose view is an `if … else if … else` (its whole body, each arm one view after its `let`s:
  `func tabList(_ key: String) -> View { if let shown = name() { Rows(name: shown) } else { Skeleton() } }`) keeps the arm it
  drew while its tests pick it, as a body's branch does and as SwiftUI and Compose keep a view by its place; the arm's views follow
  the values they draw. Before, its tests were read by the region the call is drawn in, so any write they read built the arm again
  though it picked the same one: Mention's profile drew its whole tab list again (its feed, its rows, its pictures) on each read of
  anyone into its store of people, and the page blinked.
