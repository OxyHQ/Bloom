---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`Item(…).leadingView(view)`"
---

- `Item(…).leadingView(view)`: a menu row with a view of the app in the glyph's place (a gemie's `AgentAvatar`, a picture), centred in
  its 20 pt box, over `.avatar` and `.icon`, as the kit's `DropdownMenuItem leading={…}` drew one. Bloom's menu on the web, the lens
  menu (the row's picture slot) and the sheet's on Android draw the view; the system menu on iOS draws it as the row's picture, in the
  theme of the menu's place and its own colours.
