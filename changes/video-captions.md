---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Video(…).captions([VideoCaption(url:lang:label:)])` gives a video its caption tracks (WebVTT). On the DOM each element drawn gets
  a `<track kind="subtitles">` per caption (a file of another origin is fetched once and handed over as a blob, so the video itself
  needs no CORS), which the controls' existing captions button (C) and Captions menu offer; none shows until the reader turns one on.
  On Android they are media3 side-loaded subtitles: a captions button in the toolbar (wide players), a Captions submenu in the
  settings, and the cue drawn over the foot of the picture. iOS keeps them (`Video.captions`), drawing only what a playlist carries.
