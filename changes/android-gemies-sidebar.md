---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android draws what BloomUI's `Sidebar` and Gemies ask of it: `.accessibilityState(selected:checked:disabled:)` as the view's
  semantics, `.foregroundStyle` on a `ZStack`, `.frame(width: .fit)` (CSS's `fit-content`), `HStack(alignment: .stretch)`, a
  button's `.colors(background, foreground)`, a token type written as a value's (`let rowLabel: Font` is a `TextStyle`,
  `ColorRole` a colour), modifiers on a view a value's closure draws (`mode.icon(.md).frame(…)`) or a function returns
  (`IllustrationView(…).frame(…)`), and an implicit member of a module the file does not import (`.docked`).
- A `ScrollView`'s `.refreshable { await reload() }` is pull to refresh, refreshing until the action returns; a button's
  `.stopPropagation()` is Compose's own; `EmptyState`'s `.action(c ? none : Button(…))`; an `Admonition` of several views.
- Kotlin the emitter wrote and kotlinc refused: an `Int` passed to a static an implicit member names
  (`.milliseconds(WELCOME_EXIT_MS)`), a `var` or `@State` that starts as one case of an enum with payloads, a `return` in
  `.onChange` or `Task { }`, `Date`s compared, and a map write whose value has `?:` in it.
