---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `TextField(…)` and `TextEditor(…)` take `.caret($at)`, the caret's offset in UTF-16 units (a selection's end) both ways: written as the person types or moves it, and a value set from code moves it there, after the text the same change wrote (an autocomplete puts `@handle ` in and the caret after it). `.onKeyCommand { key in … }` is asked about ArrowUp, ArrowDown, Enter, Tab and Escape (no modifier key held) before their default, and `true` keeps the key from the field: an autocomplete moves and chooses with them while its list is open. On the DOM and on Android (hardware keys there).
