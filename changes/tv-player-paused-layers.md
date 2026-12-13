---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The TV player moves as a TV app's for short and long videos ([TV](docs/tv.mdx) §4). Playing, down and up are `.onNextVideo` and
  `.onPreviousVideo`, a vertical pager: the next source slides in from below, the previous from above. Paused, the chrome rises over the
  app's shelf, a play glyph sits in the middle, up goes to the app's actions (the first focused; left and right along them) and down to
  the shelf. Back closes the actions or the shelf, then the chrome, then leaves.
- `VideoAction(label:icon:count:on:)`: an action's count beside its glyph and its state as the Button's selected paint (a like's count
  and whether it is liked), on Android's TV chrome and the web's bar.
- `.playerShelf { … }`: the app's views a paused TV player shows under its chrome (a row of other videos); Android's TV player draws it,
  the web and iOS keep it.
