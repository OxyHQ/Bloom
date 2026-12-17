---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'AudioStream(onStopped:), setOutputMuted'
---

- `AudioStream` says why it ended, once (`stopReason`, `onStopped`, typed `AudioStreamStopReason`): `.requested` for the
  program's own stop or its task leaving, and for a stop nobody asked for `.routeLost` (the microphone or the speaker went away),
  `.interrupted` (a phone call answered over it takes the audio for good) or `.failed` (the audio system failed). The web and
  Android tell it; iOS's engine follows in its own pull request. `setOutputMuted` silences the call's sound while what is queued
  plays on (a barge-in still says how much was heard); `outputLevel` reads 0 while it is muted. The Android gate's bench now
  compiles AudioStream's Kotlin.
