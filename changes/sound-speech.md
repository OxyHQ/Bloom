---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: '`SoundPlayer(…, use: .speech)`, `.pause()`, `.resume()`, `.isPaused`, `.failed`'
---

- `SoundPlayer` plays speech the person asked to hear (a reply read aloud, a voice note): `use: .speech` plays at the media volume and
  holds the app's sound while it plays (a video playing with its sound yields, the person's music pauses, and both come back when it
  ends or is paused; another source that takes the sound ends it). `pause()` holds any sound where it is and `resume()` goes on from
  there (`isPaused`); `failed` says the last play ended because its source would not play (an address that failed, a format the
  platform cannot decode, a browser that refused to start it), so the app can say so. Android plays speech as media speech with the
  audio focus for a while, given back while paused; iOS in the playback category's spoken-audio mode; the web as a ringtone holds the
  sound. An effect, a call's tone and a ringtone play as before.
