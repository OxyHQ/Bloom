---
package: '@oxy.so/bloom-language-compiler'
bump: minor
section: Added
existing: unchanged
opt-in: 'AudioStream(onFrame:)'
---

- `AudioStream` (`stdlib/Bloom/AudioStream.bloom`): the microphone and the speaker as live PCM16 streams (24 kHz mono by default),
  for a voice call over the app's own `WebSocket`. `start(cancellation:)` asks for the microphone through `Permissions`, `onFrame`
  hears each 40 ms frame as bytes `sendBytes` takes, `play(_:item:)` queues what arrives behind an 80 ms jitter buffer,
  `interrupt()` silences the speaker at once and says how much of the item was heard (`PlaybackPosition`), and `state`,
  `inputLevel` and `outputLevel` are observed. The voice path's echo cancellation and noise suppression on the web (two
  AudioWorklets the build serves as `bloom-audio-stream.js`) and Android (`AudioRecord` from `VOICE_COMMUNICATION`, `AudioTrack`
  for voice, the audio focus and the communication route; the manifest declares `RECORD_AUDIO` and `MODIFY_AUDIO_SETTINGS`). It
  holds the app's audio session (ADR 0017) and is `interrupted` by a call or another sound. iOS has the API, and answers
  `.unavailable` until its engine is built.
