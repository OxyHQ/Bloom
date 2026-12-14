---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
---

- `@Environment(\.scrollTo)`: the sibling of `\.scrollToTop`, a `(String) -> Bool`. `scrollTo(id)` takes the list of the screen the view
  is in that holds the row `id` (a `VirtualList` row, by its `.itemKey`, else its `Identifiable` item's `id`) to that row, at the top of the
  list's view, animated (at once under Reduce Motion, Android's animations off or `prefers-reduced-motion`), whether the row is drawn yet or
  not: a long list's far row, a conversation laid out from its end (`.defaultScrollAnchor(.bottom)`). It answers whether a list holds the
  row now; `false` (an id no row has, rows not arrived yet): nothing moves and nothing is kept, so a view opening at a row that loads later
  asks again when its rows change. One request on every platform: the web's `Navigator.scrollTo(id)` (`scrollToAction()`), Android's
  `TabScrollTargets.toRow(id)` (`Environment.scrollTo`), iOS's `BloomScrollTargets.toRow(id)` (`\.bloomScrollTo`), on every screen of a
  stack (a tab's page, a pushed screen, a stack's root). Nothing an app already draws changes: on Android a pushed screen or a stack's root
  now has targets for `\.scrollTo` alone, and `\.scrollToTop` still does nothing there.
