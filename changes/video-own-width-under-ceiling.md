---
package: '@oxy.so/bloom-language'
bump: minor
section: Fixed
---

- A `Video` under `.frame(maxHeight: h)` with no height (and no width, or `.full`) takes the media's own width under that ceiling on
  the DOM: `h` times its ratio, never wider than its parent (or its `maxWidth`), as tall as that width gives, so a tall video is
  narrow instead of a wide box with black bars (Mention's single video). The ratio is `.aspectRatio`'s from the first paint, else the
  video's own once its metadata loads (16:9 until then); CSS from the ratio, nothing measured. `--bl-video-ratio` is now a number.
- A `Video` with `.controls(.automatic)` built by a view (a branch around it) no longer locks the page with "A reactive computation
  keeps scheduling itself": the controls are drawn untracked, so their own state (waiting, the time) never builds the view again.
