---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
---

- BloomUI `MediaCard(label:onPress:previewURL:previewPoster:)`: `previewURL` is the video's address, and the card draws it over the
  picture itself (muted, looping, cut to the picture); `previewPoster` is what a TV shows until its first frame. `preview:` (a view) is
  deprecated: it still plays in the picture's place on a TV until its callers (Mention's TV shelves) pass `previewURL` and its poster.
