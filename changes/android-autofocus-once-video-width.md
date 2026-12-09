---
package: '@oxy.so/bloom-language'
bump: patch
section: Fixed
---

- Android: `.autoFocus()` takes the focus once, when the field's screen first shows it (kept with the screen's saved state): a field that leaves the composition and comes back (a list's first row scrolled away and back, a toolbar drawn again) no longer opens the keyboard again. `TextField`, `Search` and `TextEditor`.
- Android: a `Video` under `.frame(maxHeight:)` takes the media's own width under the ceiling (the ceiling times its ratio, never wider than its parent), as the DOM's: a tall video is narrow, not a full-width box with black bars. The ratio is `.aspectRatio`'s, else the video's once Media3 reports its size; one layout pass.
- The `filter3` glyph on Android.
