---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin native host draws a screen's chrome as Bloom's floating `PageHeader`: `.title`, `.toolbar`,
  `.toolbarLeading`, `.onBack` and `.header(Header(…).toolbarLeading { }.toolbar { }.titleAlign(…))`
  on a screen's root become the runtime's `ScreenChrome` (the header's glass islands over the content,
  which scrolls under them); `.header(false)` leaves the screen as it is. An island's views still leave
  the chrome to their React Native host. `ButtonGroup { … }` is one capsule of glass, its buttons its
  segments. An `--android-project` build is the app's root, not islands.
- `NavigationStack(tabs:action:)`: the tab bar is Bloom's floating `BottomBar` (the 62 glass capsule,
  the selected tab's pill sliding 4 in from its walls, 21 glyphs over 9.5 labels, the tick on a press)
  with the primary action beside it (the FAB squircle in the accent's glass), and the pages scroll under
  it. A tab's `icon: "avatar"` draws the reader's avatar.
- The Kotlin runtime: Inter at each weight's real `wght` (the variable face), Bloom's default avatar for
  an avatar with no picture and no name, `Button(…).label(…)` as its accessibility name, `Icon("name")`
  for an app's own registered glyphs (`AppGlyphs`), and the chrome's glyphs (`search`, `menuLine`,
  `quillPen`, `home5`, `video`, `arrowLeft`, `equalizer`, `translate2`). A screen covered by a pushed
  one hides its window glass.
