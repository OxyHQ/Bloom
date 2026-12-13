---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- The TV player moves as a TV app's for short and long videos ([TV](docs/tv.mdx) §4, its key map in one table). The focused picture is
  the scrubber (its line thickens and its knob shows) and left and right seek ±5 s; playing, up and down still page. The chrome fades in on
  the `enter` motion and away on `recede` 4.5 s after the last key. At its end a video plays once more, then the next one comes. A picture
  that leaves room around it (a tall clip) has `Corner.sm` corners.
- `VideoNowPlaying(from:text:age:)`: the row it plays from, drawn at the chrome's top, and the caption's whole text and age, which the
  caption opens into when the D-pad focuses it (up and down scroll it, then reach the author and the scrubber).
- `.playerAuthorCard { … }`: the card the chrome's author opens with the centre, at the top's leading corner on the surface; Back closes
  it, the focus back on the author. Android's TV player draws it; the web and iOS keep it.
- The motion token `recede` (1000 ms, inOutQuad): a TV player's chrome fading away once the keys stop.
- On a TV a pushed screen fades in on `fade` and out on `dismiss` over the screen under it instead of sliding from the side.
