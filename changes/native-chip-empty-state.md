---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin backend draws `Chip`, `ChipRow` and `EmptyState` as Bloom's React Native components
  draw them on Android. `Chip` takes its label, leading and trailing glyphs or views, `.style()`
  (`inverted` included), `.tint()`, `.size()` (`xs` to `2xl`), `.hue()` (every data hue, from
  Bloom's OKLCH ramps), `.selected()`, `.toggle($on)`, `.onPress`, `.onLongPress`,
  `.onClose(action, label)` and `.disabled()`. It paints through the surface material, and a press
  shows the pressed fill at once for at least 130 ms. `ChipRow` takes `.spacing()`,
  `.contentInset()`, `.ringInset()`, `.fade()`, `.keyboardTaps()` and `.disabled()`, and scrolls
  sideways without a scroll bar. `EmptyState` takes its title and content, `.icon()` (bare in the
  graphical rung, or on its disc with `.media(.circle)`), `.description()`, `.style(.compact)`,
  `.action()` and `.secondaryAction()` read from `Button`s, `.illustration()`, `.suggestions()`,
  `.suggestionsLabel()` and `.caption()`.
- A module that exports one of its views under a node's name (`public let EmptyState =
  EmptyStateView`) draws Bloom's node where its own file calls the node, with that call's modifiers,
  instead of calling its own view again. Other files still get the app's view.
- EmptyState's title and description on Kotlin are pinned to React Native's type: a test reads
  `EMPTY_STATE_GEOMETRY` and `TYPE_SCALE` and fails if the runtime's style (`headline-semibold`
  for `comfortable`, `body-medium` for `compact`) or its size, line height or weight drifts.
