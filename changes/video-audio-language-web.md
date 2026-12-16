---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
existing: unchanged
---

- `m$audioLanguage` (`Video(…).audioLanguage(…)`) and the web player's Audio menu for an HLS stream with two or more audio renditions:
  through hls.js, and through the element's own `audioTracks` where the browser plays HLS itself and lists them (Safari). Chrome's own
  HLS player (desktop and Android) lists none: a playlist whose master lists two or more alternate audio renditions is read once and
  played by hls.js from where it was; one with a single audio track, or one that cannot be read, stays with the browser as before. The reader's choice is kept in
  `localStorage` (`bloom.video.audio`, by language) with every read and write guarded, so the player works with storage blocked.
- hls.js 1.7.4 is vendored as its full build (`vendor/hls.min.js`, `dist/hls.min.mjs` byte for byte) instead of the light one, which leaves
  out alternate audio (its audio controllers are empty stubs): the lazy chunk, fetched only where the browser has no HLS of its own, is
  about 220 KB larger. Its subtitle and caption controllers are turned off (`enableWebVTT`, `enableIMSC1`, `enableCEA708Captions`), so the
  Captions menu and the side-loaded `.captions([…])` behave as before.
