---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- The DOM runtime's `Video(url:, poster:)` and `VideoPlayback`, Bloom's video without React: an
  inline `<video>` as expo-video's web view draws it (controls, fit, no picture in picture or
  fullscreen button), its poster beside it until it plays, a pool that decodes one video at a time,
  and `.autoplay()` elected as `VideoPlaybackProvider` elects (silent videos while visible, the
  audible one nearest the viewport line). `.muted`, `.loops`, `.poster`, `.contentFit`,
  `.videoGravity`, `.controls`, `.nativeControls` and `.allowsPictureInPicture` are its own.
