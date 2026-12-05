---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The DOM draws `.onScreenFocus` and `.onScreenBlur` (`$screenFocus`): the body each time the screen is in front, its cleanup when another
  screen covers it, the page is hidden or the screen goes.
- A pill `Composer` on the DOM draws its `attachments` (the tile row, with the picture, the file chip and the round remove), `suggestions` (rows of
  50 with an emoji and a line of text) and `recording` with `levels` and the cancel, stop and send callbacks (a row of 44 with a wave and three
  discs of 34), with the Compose runtime's measures. A `blob:` URL is a picture's `src`.
- A class another module declares and a file constructs (`Dictation()`, with no `init`) is imported as a value, not as a type: the DOM and React
  builds of such a file threw `Dictation is not defined`.
