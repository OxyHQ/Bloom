---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- A `ScrollView` outside a `Screen` (a sheet's content) scrolls, as SwiftUI's does: it is Bloom's
  `ScrollArea` there, with the same modifiers (`.contentView`, `.contentMargins`, `.spacing`,
  `.scrollIndicators`, `.keyboardTaps`, `.scrollDismissesKeyboard`, `.refreshable`,
  `.onEndReached`). It threw "Screen content must be rendered inside <Screen>" from Bloom's
  `ScreenScrollView`. With a Bloom before `useScreenContext`, it stays the screen's scroller.
