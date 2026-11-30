---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A `ScrollView` outside a `Screen` (a sheet's content) scrolls, as SwiftUI's does: it is React
  Native's own `ScrollView` there, given only what its modifiers set (`.contentView`,
  `.contentMargins`, `.spacing`, `.scrollIndicators`, `.keyboardTaps`, `.scrollDismissesKeyboard`,
  `.refreshable`, `.onEndReached`), so a sheet migrated from TSX draws the same tree. It threw "Screen content must be rendered inside <Screen>" from Bloom's
  `ScreenScrollView`. With a Bloom before `useScreenContext`, it stays the screen's scroller.
