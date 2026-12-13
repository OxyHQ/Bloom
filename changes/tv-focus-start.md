---
package: '@oxy.so/bloom-language-compiler'
bump: patch
section: Fixed
---

- Android TV: the app starts with the focus on the page's first card, not on the first view the system finds (a TV's rail, the
  account's sign-in): a `.defaultFocus()` that is every section's start takes the focus while it is not the person's yet, and a screen
  pushed in front (a channel) starts at its own.
- Android TV: left from a row reaches the rail; the rail keeps one Button per destination as it opens, so the focus stays on it.
- Android: a remote's arrows and centre are never a `.keyboardShortcut`; a keyboard's still are.
- Android: a stack places a child by its box when its grid root does not see all of it (a `.safeAreaPadding()` outside it): the next
  child starts where it ends, never over it.
- Android: `@Environment(\.pathname)` in a root layout around a `NavigationStack` is where the stack is (it was always `/`).
- Android TV: down from the player's picture goes into its chrome's actions (Replies).
