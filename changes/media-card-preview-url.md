---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Breaking
---

- BloomUI `MediaCard(label:onPress:preview:previewPoster:)`: `preview` is the video's address (`URL?`), not a view, and the card draws
  it over the picture itself (muted, looping, cut to the picture); `previewPoster` is what a TV shows until its first frame. A caller that
  built its own preview `Video` passes its URL and poster instead (Mention's TV shelves).
