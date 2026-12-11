---
package: '@oxy.so/bloom-language'
bump: minor
section: Added
---

- `AudioSession.shared` (ADR 0017): the app's one sound choice, kept on the device, that every `Video` reads; a video is silent when it
  says `.muted()` or the session is muted, the player controls' speaker writes the session, and one video holds the sound at a time (the one
  before pauses, a kept one is superseded). The web plays muted until the page's first gesture brings the saved sound back (a refused
  sound locks it again); Android takes the audio focus only while a video sounds (pauses on a permanent loss, ducks for a short sound),
  pauses when headphones are unplugged, plays muted on silent until the person unmutes, and its volume keys while a video plays
  turn the sound on (up) or off (down to nothing); iOS maps it to AVAudioSession's ambient and playback categories and the volume buttons.
  BloomUI's `MuteButton` (`MediaParts`) is the one mute control.
