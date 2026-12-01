---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The Kotlin runtime presents `Menu(trigger) { … }` as Bloom's menu sheet, the way React Native's
  `DropdownMenu` shows it on a phone (`SheetShell` over a detached `BottomSheet`). The sheet:
  - floats 16dp in from the sides and above the navigation bar, with a 20dp corner on the
    theme's background, and has the pressable handle;
  - blurs and dims the app behind it, as Bloom's `Backdrop` does;
  - rises on the sheet's spring;
  - closes from the handle, a press outside, Back or a pull down.
- Rows take the touch geometry: 44dp, a 20dp glyph in the quiet ink, a 10dp corner.
  - `Item` takes `.icon`, `.iconSize`, `.iconForeground`, `.destructive()`, `.disabled()`,
    `.checked(…)`, `.keepOpen()` and `.onPress`, and a choice ticks in its gutter.
  - `Section` takes `.title` and `.selection`, and is set apart from the rows beside it (`setApart`).
  - `Divider()` in a menu is the menu's separator.
  - `.menuStyle(…)` and `.presented($open)` are read. The lens menu (`.platform` on Android 13+)
    is still to come, so both styles show the sheet for now.
- `Colors.page` is a host's page fill (`colors["page"]`), kept apart from the theme's
  `background`. The stack's screens, the lenses and `surfaceFill` read it; a sheet draws on the
  background.
- `Icon(…).label(…)` gives a glyph an accessibility name.
