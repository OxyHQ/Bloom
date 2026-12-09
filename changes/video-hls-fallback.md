---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- A `Video` plays an HLS playlist (`.m3u8`, Oxy's `?variant=hls_master`, or one proxied with `?url=`) on every browser: where the
  browser plays HLS itself (Safari, Chrome on Android) the element is given it; elsewhere (Chrome on a desktop, Firefox) it plays
  through Media Source Extensions with hls.js 1.7.4, vendored byte for byte (`runtime/web/src/vendor/hls.light.min.js`, its Apache 2.0
  licence beside it) and fetched as a chunk of its own only then, adaptive by bandwidth and capped to the player's size, ten seconds
  ahead as on Android. A media error is recovered once.
- `Video(url: hls).fallback(original)` (also on `Video(player:)`): the original file behind the playlist, played from where the
  playlist was, still playing, if it fails (its manifest, its segments, a browser with neither HLS nor Media Source Extensions), on the
  DOM, Android (media3) and iOS (AVPlayer). Without one a failed source shows the unavailable message.
- A position set before the media's length is known (a seek, a resume) is kept and applied once it is. A `play()` the browser refuses
  for a reason other than its autoplay policy no longer mutes the player.
