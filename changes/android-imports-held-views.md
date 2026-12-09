---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android imports another module's type by name only where one module declares it: Gemies' two `SettingsPage`s are each file's
  own again. A view a builder holds in a `let` is declared as a value only where the builder reads it as one. A glyph named with
  `Line` selects as its stem's `Fill` on a tab (`checkboxCircleLine`, `checkboxCircleFill`).
