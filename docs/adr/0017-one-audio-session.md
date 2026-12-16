# ADR 0017: One audio session

- **Status:** accepted 2026-12-10 (the owner asked for a complete audio system after the feed's unmute button did nothing).
- **Builds on:** [ADR 0015](0015-one-surface-one-glass.md) (one Button: the mute control is a Button configuration).

## Why

Mention's feed drew an unmute button whose press reached nothing: the feed passed no `muted` and no `onMute`, so every video stayed muted.
Each surface had its own mute state (the feed's `muted: true`, Clips' `@State muted`, the story viewer's, the player controls' writing their
own `VideoPlayer.isMuted`), none kept, none shared. The original app had one store (`videoMuteStore`, `pref:global:videoMuted`): unmuting a
video unmuted them all, and the choice was remembered. The fix is that store, once, in Bloom, so no app can lose it again.

## Decision

**One session, the app's.** `AudioSession.shared` (`stdlib/Bloom/AudioSession.bloom`) is whether media plays with sound: one choice for the
whole app, kept on the device (the web's `localStorage` key `bloom.audio`, Android's preferences `bloom.audio`, iOS's `KeyValueStore`).
`setMuted(_:)` and `toggleMuted()` change it; `isMuted` and `isLocked` are observed. The runtimes own it (`runtime/web/src/audio-session.ts`,
`BloomAudio.kt`, `AudioSession.swift`); the standard library's class follows them.

**Every player reads it.** A `Video` (and a `VideoPlayer`) is silent when it says so (`.muted()`, `VideoPlayer.isMuted`: a GIF, a preview,
a camera's) or when the session is muted. `.muted(false)` leaves it to the session. No component keeps a mute state of its own: the player
controls' speaker and `MuteButton` (BloomUI's `MediaParts`: a glass circle Button over a feed's video or a reel, `look: .plain` in a
story's chrome; the one mute control of every app and package) write the session.

**One source at a time.** A video that starts with its sound claims the session; the one that held it yields (it pauses; a kept player,
the shell's dock, is told it was superseded). A silent one claims nothing, so a muted preview plays beside one with sound.

**A call is not media** (added 2026-12-16 with `AudioStream`, `stdlib/Bloom/AudioStream.bloom`). A live voice stream (a gemie's call)
is heard whatever the media's mute says, and holds the sound while it runs: a video with its sound yields (the web's `claimAudio`, the
system's audio focus on Android, which the players follow), and the person's music pauses. Another sound that takes it (a phone call,
another app's call, a video the person plays) makes the stream `interrupted` (no frames out, the speaker silent, nothing lost) until it
is over; a short sound ducks it. On Android the stream is in the communication mode with the voice path's echo canceller while it
runs, and its speaker follows a headset or Bluetooth device, else the loudspeaker or the earpiece (`route`).

**The platforms' rules.**

| | Web | Android | iOS |
| --- | --- | --- | --- |
| nothing saved | muted | sound | sound |
| autoplay with sound refused | a page plays muted until its first gesture (`navigator.userActivation`), which brings the saved sound back; a refused `play()` locks it again; the press of a mute button that unlocks the page turns the sound on | — | — |
| other apps | — | the system's audio focus only while a video sounds (a muted feed never stops the person's music); a permanent loss pauses it (as the reader's pause), a transient loss pauses until it ends, a short sound ducks it | AVAudioSession |
| silent mode | — | ringer on silent (not vibrate): muted until the person unmutes | ambient category for a sound restored at launch (the switch silences it), playback once the person unmutes |
| headphones unplugged | — | pause (`AUDIO_BECOMING_NOISY`) while it sounds | the system's |
| volume keys while a video plays | — | up turns the sound on, down to nothing (or mute) turns it off; the key still changes the volume | `outputVolume`: the same |
| system controls | `navigator.mediaSession` for the video with `.nowPlaying` | a media3 `MediaSession` for it | — |

**Taps stay the control's.** A Button is the innermost pressable (the web stops the click; Compose's nested clickable consumes it), so a
mute press never opens the post under it nor reaches the picture's own tap.

## Consequences

- An app deletes its mute plumbing (Mention: `FeedActions.onMute`, `PostItem.muted`, Clips' and the story viewer's state, `VideoMuteStore`).
- A voice stream's tests: `runtime/web/src/__tests__/audio-stream.test.ts` (the worklets as they are, the session's claim and its
  return, a tone looped back from the microphone to the speaker) and `tests/jvm/PcmStreamConformance.kt` (Android's buffers).
- Tests: `runtime/web/src/__tests__/audio-session.test.ts` (the choice kept across a relaunch, the locked page and its first gesture, the
  unlocking press, a refusal, one source, every player following), the controls' and the pool's tests on the session, `MediaPartsTests`.
