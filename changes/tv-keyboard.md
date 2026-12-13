---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomUI's `TVKeyboard` ([TV](docs/tv.mdx) §6): the TV's on-screen keyboard, a TV app's search keyboard as a grid of Bloom's Buttons
  the D-pad moves over, one focus section. `TVKeyboard(text: $text, onSearch: { … })` types into the screen's text: four rows of seven
  characters and an action (delete, clear, the numbers' page `123?`, the accented letters' page `àé`; `abc` back to the letters), then
  the space bar and Search. What a key does is plain functions (`tvKeyboardRows`, `tvKeyboardType`, `tvKeyboardPage`), held by
  `bloom test`.
- Icons: `backspace` and `spaceBar` (Material's `backspace` and `space_bar`).
