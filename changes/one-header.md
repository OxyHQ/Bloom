---
package: '@oxy.so/bloom-language'
bump: minor
section: Changed
---

- A sheet's and a dialog's header is Bloom's `TopToolbar` (ADR 0018). A bottom sheet's grabber is the top of the toolbar that speaks for
  it (the screen's in the sheet, or the sheet's own bare one: the 16 strip alone), not a block of its own: the title sits right under the
  grabber, the room the toolbar reserves counts the strip, and a drag on the whole toolbar moves the sheet. Kotlin's toolbar draws it in
  its top padding and the sheet's bare strip is a row of the card, not a handle laid over the content. A `Dialog`'s `.topToolbar(…)` is
  the same toolbar, its content that toolbar's screen, ending with the dialog's close (the old `{ title, largeTitle }` is read as one);
  the DOM's own dialog bar is gone. BloomUI's settings dialog draws each pane's toolbar instead of a bar of its own.
