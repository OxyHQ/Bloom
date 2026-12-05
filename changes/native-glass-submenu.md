---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- Android host: `Submenu("Share") { Item(…) … }` compiles to a runtime composable. On the glass menu it is a row with a chevron
  that opens its own rows in place of the menu's (the engine's submenu layer); elsewhere its rows are a section under its title.
