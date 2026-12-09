---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `Video(…).nowPlaying(VideoNowPlaying(title:artist:artwork:))` says what plays to the system's media controls while the video
  plays: `navigator.mediaSession` on the DOM (its metadata, the playback state and position, and play, pause, seek back and forward,
  seek to, and next when `.upNext` and `.onAutoplayNext` offer one), a media3 `MediaSession` over the decoder on Android (headset and
  Bluetooth buttons, the Assistant; the generated app links `media3-session`), and `MPNowPlayingInfoCenter` with the remote commands
  on iOS. One video holds them at a time, the last that started, and lets them go when its view goes. Nothing plays in the
  background.
