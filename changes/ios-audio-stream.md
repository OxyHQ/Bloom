---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: "`AudioStream(…).start()` on iOS"
---

- iOS: `AudioStream` streams for real (it answered `.unavailable`): `AVAudioEngine` with the input's voice processing (echo
  cancellation, noise suppression, gain control) under the session's `playAndRecord` voice chat, the microphone cut into PCM16 frames
  at the stream's rate (24 kHz by default) for `onFrame`, the speaker pulled from the same jitter buffer as Android and the web
  (`prebufferMs`, 100 ms of quiet, `interrupt()` saying how much of the item was heard), the input's mute keeping the microphone open,
  the levels both ways, the session's interruptions as `.interrupted`, the loudspeaker or the earpiece unless a headset or Bluetooth
  device is connected (`activeRoute` following), and BloomUI's `AudioSession` leaving the category alone while a stream holds it.
- iOS: #2231's surface too: `stopReason` and `onStopped` (`.requested`; `.routeLost` when the media services reset or the route's
  device goes with nothing left; `.interrupted` when an interruption ends without letting the stream resume; `.failed` when the
  engine cannot run again) and `setOutputMuted` / `isOutputMuted` (the queue plays on silently, `outputLevel` 0).
