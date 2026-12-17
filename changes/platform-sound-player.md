---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'SoundPlayer(_:use:loops:onEnded:)'
---

- `SoundPlayer` (Sound.bloom): a short sound or one that loops (a ringtone, a ringback), from a sound the app packs, by its name
  (`SoundPlayer("voice-connect")`), or an address; `play()`, `stop()`, `isPlaying`, `onEnded`. What it is for (`SoundUse`) says how it
  shares the device's sound, coherent with `AudioStream`'s session: `.effect` plays beside whatever plays and holds nothing, `.callTone`
  comes out where the call's voice does, and `.ringtone` holds the sound while it rings (a video yields, the person's music pauses). The
  web plays an `<audio>` element, Android a `MediaPlayer` with the use's audio attributes, iOS an `AVAudioPlayer` within a call's
  session or in the use's category. `assets/` and `App(resources:)` now pack sounds (`.mp3`, `.m4a`, `.aac`, `.wav`, `.ogg`) beside
  pictures, and `bloom dev web` serves them under their audio types.
