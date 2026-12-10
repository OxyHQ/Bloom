---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Video(…).onCaption { text in … }`: the app draws a video's captions itself (a reel's words over the picture). The track of the
  reader's language (else the first) is followed without being drawn, and the words of the cue showing are handed over as they change,
  `""` between cues: a hidden text track on the DOM (`cuechange`), media3's cues on Android. iOS draws no side-loaded WebVTT yet.
- The captions the reader turns on stay on, in their language, for the next video drawn in the same view (autoplay, a suggestion), as
  YouTube's do, on the DOM and Android.
